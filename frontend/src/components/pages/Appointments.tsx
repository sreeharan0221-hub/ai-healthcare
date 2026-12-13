'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Heart, Calendar, Clock, MapPin, Activity, 
  ShieldAlert, Search, Bot, Sparkles, Plus, 
  Phone, ArrowRight, User, CheckCircle, Loader2 
} from 'lucide-react';
import { cn } from '@/frontend/lib/utils';
import { createAppointment, getAppointments } from '@/frontend/lib/storage';
import { logToSplunk } from '@/frontend/lib/splunk-client';

interface AppointmentsProps {
  userProfile: {
    name: string;
    email: string;
    bloodGroup: string;
    allergies: string[];
    medications: string[];
    conditions: string[];
    onboardingComplete: boolean;
  };
}

interface Hospital {
  id: string;
  name: string;
  distance: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  openingHours?: string;
  emergency?: string;
  provider?: string;
}

const SPECIALTIES = [
  'Cardiologist',
  'Dermatologist',
  'General Physician',
  'Pediatrician',
  'Neurologist',
  'Orthopedic',
];

export default function Appointments({ userProfile }: AppointmentsProps) {
  // Symptom Checker State
  const [symptoms, setSymptoms] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<{
    specialty: string;
    urgency: string;
    analysis: string;
    advice: string;
    disclaimer?: string;
  } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Geolocation & Hospital State
  const [coordinates, setCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [hospitalsLoading, setHospitalsLoading] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [searchCity, setSearchCity] = useState('');
  const [activeHospital, setActiveHospital] = useState<Hospital | null>(null);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [hospitalProvider, setHospitalProvider] = useState<string>('');

  // Booking State
  const [selectedSpecialty, setSelectedSpecialty] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);

  // Bookings list
  const [myBookings, setMyBookings] = useState<any[]>([]);

  const fetchNearbyHospitals = async (opts: {
    lat?: number;
    lng?: number;
    city?: string;
    specialty?: string;
  }) => {
    setHospitalsLoading(true);
    try {
      const params = new URLSearchParams({ category: 'hospital', limit: '8' });
      if (typeof opts.lat === 'number' && typeof opts.lng === 'number') {
        params.set('lat', String(opts.lat));
        params.set('lng', String(opts.lng));
      }
      if (opts.city?.trim()) {
        params.set('city', opts.city.trim());
      }
      if (opts.specialty?.trim()) {
        params.set('specialty', opts.specialty.trim());
      }

      const res = await fetch(`/api/hospitals?${params.toString()}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to fetch nearby hospitals');
      }
      const data = (await res.json()) as {
        facilities?: Hospital[];
        center?: { lat: number; lng: number } | null;
        city?: string;
        provider?: string;
      };
      setHospitals(Array.isArray(data.facilities) ? data.facilities : []);
      setHospitalProvider(data.provider || '');
      if (data.center) {
        setCoordinates(data.center);
      }
      if (!opts.city && data.city) {
        setSearchCity(data.city);
      }
    } catch (err: unknown) {
      setLocationError(
        err instanceof Error ? err.message : 'Unable to load nearby hospitals from API.'
      );
      setHospitals([]);
    } finally {
      setHospitalsLoading(false);
    }
  };

  const detectLocation = () => {
    setLocationLoading(true);
    setLocationError(null);

    const callLocationApi = async (lat?: number, lng?: number) => {
      try {
        const response = await fetch('/api/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng })
        });
        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          setLocationError(errData.error || 'Could not resolve location. Please enter your city manually.');
          return;
        }
        const data = await response.json();

        const coords = { lat: data.lat, lng: data.lng };
        setCoordinates(coords);
        if (data.city) {
          setSearchCity(data.city);
        }

        await fetchNearbyHospitals({
          lat: data.lat,
          lng: data.lng,
          city: data.city,
          specialty: selectedSpecialty || undefined,
        });

        logToSplunk('location_services', {
          action: 'location_detected_via_api',
          lat: data.lat,
          lng: data.lng,
          city: data.city,
          provider: data.provider
        }, { severity: 'Info' });
      } catch {
        setLocationError('Could not resolve location. Please enter your city manually.');
      } finally {
        setLocationLoading(false);
      }
    };

    if (typeof window !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          void callLocationApi(position.coords.latitude, position.coords.longitude);
        },
        (error) => {
          console.warn('Browser Geolocation failed, trying server-side location lookup:', error);
          void callLocationApi();
        },
        { timeout: 8000 }
      );
    } else {
      void callLocationApi();
    }
  };

  // Fetch user bookings on mount and detect live location + real nearby hospitals
  useEffect(() => {
    async function loadBookings() {
      const data = await getAppointments(userProfile.email);
      setMyBookings(data);
    }
    void loadBookings();
    detectLocation();
  }, [userProfile.email]);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCity.trim()) return;
    setLocationError(null);
    setActiveHospital(null);

    await fetchNearbyHospitals({
      city: searchCity.trim(),
      specialty: selectedSpecialty || undefined,
    });

    logToSplunk('location_services', {
      action: 'hospital_search_by_city',
      city: searchCity
    }, { severity: 'Info' });
  };

  const handleSymptomAnalysis = async () => {
    if (!symptoms.trim() || isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalysisResult(null);
    setAnalysisError(null);

    try {
      const response = await fetch('/api/symptoms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symptoms, userProfile })
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Symptom analysis failed');
      }
      const data = await response.json();

      setAnalysisResult(data);
      setSelectedSpecialty(data.specialty);
      setSelectedDoctor(`On-Duty ${data.specialty} Specialist`);

      logToSplunk('symptom_checker', {
        action: 'symptoms_analyzed_success',
        specialtyRecommended: data.specialty,
        urgency: data.urgency
      }, { severity: data.urgency === 'Critical SOS' ? 'Critical' : 'Success' });

    } catch (err: unknown) {
      console.warn('Symptom analyzer request failed:', err);
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to reach AI symptom analyzer right now.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!selectedSpecialty || !selectedDoctor || !selectedDate || !selectedTime || !activeHospital) return;
    setBookingLoading(true);

    const appt = {
      specialty: selectedSpecialty,
      doctorName: selectedDoctor,
      hospitalName: activeHospital.name,
      appointmentTime: `${selectedDate}T${selectedTime}:00`,
      status: 'Confirmed'
    };

    try {
      const saved = await createAppointment(userProfile.email, appt);
      setMyBookings(prev => [saved, ...prev]);
      setBookingSuccess(true);

      logToSplunk('appointment_booking', {
        action: 'appointment_created',
        specialty: appt.specialty,
        doctor: appt.doctorName,
        hospital: appt.hospitalName,
        time: appt.appointmentTime
      }, { severity: 'Success' });

    } catch (err) {
      console.error('Failed to create appointment:', err);
      alert('Error booking appointment.');
    } finally {
      setBookingLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Welcome Panel */}
      <div className="glass-panel p-6 rounded-2xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="absolute -left-20 -top-20 w-60 h-60 bg-medical-blue/15 rounded-full blur-[80px] pointer-events-none" />
        <div className="z-10">
          <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-medical-blue" />
            Book AI-Recommended Appointments
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Let AI Health Guard analyze symptoms to direct you to the correct specialist, locate nearby facilities, and book slots in one click.
          </p>
        </div>
        <button 
          onClick={detectLocation}
          className="z-10 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-semibold text-white transition duration-200"
        >
          <MapPin className="w-4 h-4 text-medical-teal" />
          Detect Live Location
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        
        {/* Step 1: AI Symptom Triage */}
        <div className="lg:col-span-2 glass-panel p-6 rounded-2xl space-y-4 h-fit">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-medical-blue/15 border border-medical-blue/30 flex items-center justify-center text-medical-blue">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">AI Symptom Analyzer</h3>
              <p className="text-[10px] text-slate-500">Describe what you are feeling</p>
            </div>
          </div>

          <div className="space-y-3">
            <textarea
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              className="glass-input w-full px-3.5 py-3 text-xs h-28 resize-none"
              placeholder="Describe symptoms (e.g., 'Experiencing chest pain that radiates to my left arm, along with mild dizziness...')"
            />
            <button
              onClick={handleSymptomAnalysis}
              disabled={!symptoms.trim() || isAnalyzing}
              className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-medical-blue to-medical-teal rounded-xl text-xs font-bold text-white shadow-[0_0_20px_rgba(0,210,255,0.15)] hover:shadow-[0_0_30px_rgba(0,210,255,0.3)] transition-all duration-300 disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Analyzing Symptoms...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Analyze Symptoms & Triage
                </>
              )}
            </button>
          </div>

          {/* AI Symptom Results */}
          {analysisError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
              {analysisError}
            </div>
          )}

          <AnimatePresence>
            {analysisResult && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="pt-4 border-t border-white/5 space-y-4"
              >
                <div className={cn(
                  "p-3.5 rounded-xl border text-xs space-y-2",
                  analysisResult.urgency === 'Critical SOS' ? 'bg-rose-500/10 border-rose-500/30' :
                  analysisResult.urgency.includes('24') ? 'bg-amber-500/10 border-amber-500/30' :
                  'bg-emerald-500/10 border-emerald-500/30'
                )}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Recommended Referral:</span>
                    <span className={cn(
                      "px-2 py-0.5 rounded text-[9px] font-bold uppercase border",
                      analysisResult.urgency === 'Critical SOS' ? 'bg-rose-500/20 border-rose-500/30 text-rose-400' :
                      analysisResult.urgency.includes('24') ? 'bg-amber-500/20 border-amber-500/30 text-amber-400' :
                      'bg-emerald-500/20 border-emerald-500/30 text-emerald-400'
                    )}>
                      {analysisResult.urgency}
                    </span>
                  </div>
                  <p className="text-[13px] font-bold text-white">{analysisResult.specialty}</p>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Triage Analysis</p>
                  <p className="p-3 bg-white/3 border border-white/5 rounded-xl text-slate-300 leading-relaxed font-mono">
                    {analysisResult.analysis}
                  </p>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="text-[10px] text-slate-500 uppercase font-semibold">Home Care Guidance</p>
                  <p className="p-3 bg-white/3 border border-white/5 rounded-xl text-slate-300 leading-relaxed font-mono">
                    {analysisResult.advice}
                  </p>
                </div>

                <p className="text-[9px] text-slate-500 italic leading-relaxed">
                  âš ï¸ {analysisResult.disclaimer}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Step 2 & 3: Facility Locator & Booking Form */}
        <div className="lg:col-span-3 space-y-6">
          
          {/* Facility Locator */}
          <div className="glass-panel p-6 rounded-2xl space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-medical-teal" /> Nearby Hospital Locator
                </h3>
                {(coordinates || hospitalProvider) && (
                  <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                    {coordinates ? `${coordinates.lat.toFixed(4)}, ${coordinates.lng.toFixed(4)}` : ''}
                    {hospitalProvider ? ` · ${hospitalProvider}` : ''}
                  </p>
                )}
              </div>
              <form onSubmit={handleCitySearch} className="flex gap-2">
                <input
                  type="text"
                  value={searchCity}
                  onChange={(e) => setSearchCity(e.target.value)}
                  placeholder="Enter city (e.g. Mumbai)"
                  className="glass-input px-3 py-1.5 text-xs w-40"
                />
                <button type="submit" disabled={hospitalsLoading} className="p-2 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition disabled:opacity-50">
                  {hospitalsLoading || locationLoading ? <Loader2 className="w-3.5 h-3.5 text-white animate-spin" /> : <Search className="w-3.5 h-3.5 text-white" />}
                </button>
              </form>
            </div>

            {locationError && (
              <p className="text-[10px] text-amber-400 bg-amber-500/5 p-2 rounded-lg border border-amber-500/10">
                {locationError}
              </p>
            )}

            {/* Hospitals Grid */}
            {hospitalsLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-medical-teal" />
                Searching real nearby hospitals...
              </div>
            ) : hospitals.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-500">
                No hospitals loaded yet. Click &ldquo;Detect Live Location&rdquo; or search a city name above.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {hospitals.map((hospital) => {
                  const isActive = activeHospital?.id === hospital.id;
                  return (
                    <button
                      key={hospital.id}
                      onClick={() => {
                        setActiveHospital(hospital);
                        setBookingSuccess(false);
                      }}
                      className={cn(
                        "text-left p-3.5 rounded-xl border flex flex-col justify-between gap-2 transition duration-200",
                        isActive ? 'border-medical-blue bg-medical-blue/5' : 'border-white/5 hover:border-white/12'
                      )}
                    >
                      <div>
                        <div className="flex justify-between items-start gap-1">
                          <h4 className="text-xs font-semibold text-white leading-tight">{hospital.name}</h4>
                          <span className="text-[9px] text-slate-500 font-mono shrink-0">{hospital.distance}</span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1 line-clamp-2">{hospital.address}</p>
                      </div>
                      <div className="flex justify-between items-center text-[10px] border-t border-white/5 pt-2 mt-1 gap-2">
                        <span className="text-emerald-400 font-medium truncate">
                          {hospital.openingHours || (hospital.emergency === 'yes' ? '24/7 Emergency' : 'Verified Facility')}
                        </span>
                        <span className="text-slate-500 font-mono shrink-0">{hospital.phone}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Booking Configurator */}
          <AnimatePresence>
            {activeHospital && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="glass-panel p-6 rounded-2xl space-y-4"
              >
                <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-medical-blue" />
                  Select Booking Slot at {activeHospital.name.split(' ')[0]}
                </h3>

                {bookingSuccess ? (
                  <div className="p-6 border border-emerald-500/20 bg-emerald-500/5 rounded-xl text-center space-y-3">
                    <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
                    <div>
                      <h4 className="text-sm font-bold text-white">Appointment Confirmed!</h4>
                      <p className="text-xs text-slate-400 mt-1">
                        Your slot with **{selectedDoctor}** on **{selectedDate}** at **{selectedTime}** is scheduled.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setBookingSuccess(false);
                        setActiveHospital(null);
                      }}
                      className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-white hover:bg-white/10 transition mt-2"
                    >
                      Book Another
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Doctor Specialty & Physician Select */}
                      <div className="space-y-3">
                        <div>
                          <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Specialty Needed</label>
                          <select
                            value={selectedSpecialty}
                            onChange={(e) => {
                              const spec = e.target.value;
                              setSelectedSpecialty(spec);
                              setSelectedDoctor(spec ? `On-Duty ${spec} Specialist` : '');
                            }}
                            className="glass-input w-full px-3 py-2 text-xs mt-1.5 bg-slate-950"
                          >
                            <option value="">-- Select Specialty --</option>
                            {SPECIALTIES.map(spec => (
                              <option key={spec} value={spec}>{spec}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Clinician / Department</label>
                          <input
                            type="text"
                            value={selectedDoctor}
                            onChange={(e) => setSelectedDoctor(e.target.value)}
                            placeholder={selectedSpecialty ? `On-Duty ${selectedSpecialty} Specialist` : 'Select specialty first'}
                            className="glass-input w-full px-3 py-2 text-xs mt-1.5"
                            disabled={!selectedSpecialty}
                          />
                        </div>
                      </div>

                      {/* Date & Time Select */}
                      <div className="space-y-3">
                        <div>
                          <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Date</label>
                          <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                            className="glass-input w-full px-3 py-2 text-xs mt-1.5 bg-slate-950"
                            min={new Date().toISOString().split('T')[0]}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Time Slot</label>
                          <select
                            value={selectedTime}
                            onChange={(e) => setSelectedTime(e.target.value)}
                            className="glass-input w-full px-3 py-2 text-xs mt-1.5 bg-slate-950"
                          >
                            <option value="">-- Select Time --</option>
                            {['09:00', '10:00', '11:00', '13:30', '14:30', '15:30', '16:30'].map(t => (
                              <option key={t} value={t}>{t} AM/PM</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handleConfirmBooking}
                      disabled={!selectedSpecialty || !selectedDoctor || !selectedDate || !selectedTime || bookingLoading}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-medical-blue to-medical-teal rounded-xl text-xs font-bold text-white shadow-[0_0_20px_rgba(0,210,255,0.15)] hover:shadow-[0_0_30px_rgba(0,210,255,0.3)] transition-all duration-300 disabled:opacity-30"
                    >
                      {bookingLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Scheduling...
                        </>
                      ) : (
                        <>
                          <CheckCircle className="w-4 h-4" /> Confirm & Book Appointment
                        </>
                      )}
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bookings List */}
          {myBookings.length > 0 && (
            <div className="glass-panel p-6 rounded-2xl space-y-4">
              <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-medical-teal" /> Your Scheduled Consultations ({myBookings.length})
              </h3>
              <div className="space-y-3 max-h-[200px] overflow-y-auto pr-1">
                {myBookings.map((appt, idx) => (
                  <div key={idx} className="p-3 bg-white/3 border border-white/5 rounded-xl flex items-center justify-between text-xs">
                    <div className="space-y-0.5">
                      <h4 className="font-bold text-white">{appt.doctorName || appt.doctor_name}</h4>
                      <p className="text-[10px] text-slate-400">{appt.specialty} Â· {appt.hospitalName || appt.hospital_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-semibold text-medical-blue">
                        {appt.appointmentTime ? appt.appointmentTime.replace('T', ' ').slice(0, 16) : appt.appointment_time}
                      </p>
                      <span className="inline-block mt-1 px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded text-[9px] font-bold uppercase">
                        {appt.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
