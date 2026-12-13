'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Activity, FileText,
  Scan, Shield, Users, Globe, AlertTriangle, LogOut,
  ChevronLeft, ChevronRight, Menu, X,
  Calendar, Plane, Smile, Utensils, FolderLock
} from 'lucide-react';
import { cn } from '@/frontend/lib/utils';
import { UserButton } from '@clerk/nextjs';

import Home from './pages/Home';
import ReportAnalyzer from './pages/ReportAnalyzer';
import MedicineScanner from './pages/MedicineScanner';
import SafetyCenter from './pages/SafetyCenter';
import FamilyHealth from './pages/FamilyHealth';
import Assistant from './pages/Assistant';
import EmergencyMode from './pages/EmergencyMode';
import Appointments from './pages/Appointments';
import TravelAssistant from './pages/TravelAssistant';
import WellnessTracker from './pages/WellnessTracker';
import NutritionTwin from './pages/NutritionTwin';
import HealthVault from './pages/HealthVault';

interface DashboardProps {
  userProfile: {
    name: string;
    email: string;
    picture?: string | null;
    bloodGroup: string;
    allergies: string[];
    medications: string[];
    conditions: string[];
    onboardingComplete: boolean;
  };
  onLogout: () => void;
  isOffline?: boolean;
}

export default function Dashboard({ userProfile, onLogout, isOffline }: DashboardProps) {
  const [activePage, setActivePage] = useState('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [elderlyMode, setElderlyMode] = useState(false);

  const navItems = [
    { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'nutrition', label: 'Nutrition Twin', icon: Utensils },
    { id: 'vault', label: 'Health Vault', icon: FolderLock },
    { id: 'appointments', label: 'Book Appointments', icon: Calendar },
    { id: 'travel', label: 'Travel Assistant', icon: Plane },
    { id: 'wellness', label: 'Wellness Tracker', icon: Activity },
    { id: 'scanner', label: 'Medicine Scanner', icon: Scan },
    { id: 'safety', label: 'Safety Center', icon: Shield },
    { id: 'family', label: 'Family Health', icon: Users },
    { id: 'assistant', label: 'AI Assistant', icon: Globe },
    { id: 'reports', label: 'Report Analyzer', icon: FileText },
  ];

  const renderPage = () => {
    switch (activePage) {
      case 'home': return <Home userProfile={userProfile} />;
      case 'nutrition': return <NutritionTwin userProfile={userProfile} />;
      case 'vault': return <HealthVault userProfile={userProfile} />;
      case 'appointments': return <Appointments userProfile={userProfile} />;
      case 'travel': return <TravelAssistant userProfile={userProfile} />;
      case 'wellness': return <WellnessTracker userProfile={userProfile} />;
      case 'reports': return <ReportAnalyzer userProfile={userProfile} />;
      case 'scanner': return <MedicineScanner userProfile={userProfile} />;
      case 'safety': return <SafetyCenter userProfile={userProfile} />;
      case 'family': return <FamilyHealth userProfile={userProfile} />;
      case 'assistant': return <Assistant userProfile={userProfile} />;
      case 'emergency': return <EmergencyMode userProfile={userProfile} />;
      default: return <Home userProfile={userProfile} />;
    }
  };

  const currentPageTitle = activePage === 'emergency' 
    ? 'Emergency Mode' 
    : navItems.find(n => n.id === activePage)?.label || 'Dashboard';

  return (
    <div className={cn("min-h-screen bg-background flex", elderlyMode && "elderly-mode")}>
      {/* Desktop Sidebar */}
      <aside className={cn(
        "hidden lg:flex flex-col border-r border-aubergine-deep/10 bg-white/75 backdrop-blur-xl transition-all duration-300 h-screen sticky top-0",
        sidebarCollapsed ? 'w-[72px]' : 'w-[248px]'
      )}>
        {/* Sidebar Header */}
        <div className={cn(
          "flex items-center p-4 border-b border-aubergine-deep/10",
          sidebarCollapsed ? "justify-center" : "justify-between"
        )}>
          {!sidebarCollapsed && (
            <span className="font-display font-bold text-sm text-aubergine-deep tracking-tight">AI Health Guard</span>
          )}
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-1 rounded-md hover:bg-aubergine-deep/5 text-aubergine-muted transition"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const IconComp = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                className={cn(
                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 cursor-pointer",
                  isActive
                    ? 'bg-gradient-to-r from-marigold-soft via-marigold-bright/15 to-transparent text-aubergine-deep font-semibold border border-marigold/35 shadow-xs'
                    : 'text-aubergine-muted hover:text-aubergine-deep hover:bg-ice-silver-soft/80',
                  sidebarCollapsed && 'justify-center px-0'
                )}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <IconComp className={cn("w-4 h-4 shrink-0", isActive ? 'text-marigold' : 'text-aubergine-muted')} />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Emergency + Profile at Bottom */}
        <div className="p-2 space-y-1.5 border-t border-white/5">
          <button
            onClick={() => setElderlyMode(!elderlyMode)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200",
              elderlyMode
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5',
              sidebarCollapsed && 'justify-center px-0'
            )}
          >
            <Smile className="w-4 h-4 shrink-0 text-amber-400" />
            {!sidebarCollapsed && <span>Elderly Care: {elderlyMode ? 'ON' : 'OFF'}</span>}
          </button>

          <button
            onClick={() => setActivePage('emergency')}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all duration-200",
              activePage === 'emergency'
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                : 'text-rose-500 hover:bg-rose-500/10',
              sidebarCollapsed && 'justify-center px-0'
            )}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Emergency SOS</span>}
          </button>

          <div className={cn(
            "flex items-center gap-3 px-3 py-3 rounded-xl bg-white/3 border border-white/5",
            sidebarCollapsed && 'justify-center px-1.5'
          )}>
            <div className="shrink-0 flex items-center justify-center">
              {userProfile.picture ? (
                <img
                  src={userProfile.picture}
                  alt={userProfile.name}
                  className="w-7 h-7 rounded-full object-cover border border-medical-blue/30"
                />
              ) : isOffline ? (
                <div className="w-7 h-7 rounded-full bg-medical-blue/20 border border-medical-blue/30 flex items-center justify-center text-[10px] font-bold text-white uppercase shrink-0">
                  {userProfile.name.split(' ').map(n => n[0]).join('').substring(0, 2)}
                </div>
              ) : (
                <UserButton appearance={{ elements: { avatarBox: "w-7 h-7" } }} />
              )}
            </div>
            {!sidebarCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">{userProfile.name}</p>
                <p className="text-[10px] text-slate-500 truncate">{userProfile.email}</p>
              </div>
            )}
            {!sidebarCollapsed && (
              <button onClick={onLogout} className="p-1 rounded-md hover:bg-white/5 text-slate-500 transition">
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Nav / Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-slate-950/95 backdrop-blur-md border-b border-white/5 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-display font-bold text-sm text-white">{currentPageTitle}</span>
        </div>
        <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2 rounded-lg bg-white/5 border border-white/10">
          {mobileMenuOpen ? <X className="w-4 h-4 text-white" /> : <Menu className="w-4 h-4 text-white" />}
        </button>
      </div>

      {/* Mobile Slide-Over Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="lg:hidden fixed inset-0 z-40 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute right-0 top-0 bottom-0 w-[270px] bg-slate-950/95 backdrop-blur-xl border-l border-white/10 p-4 flex flex-col justify-between overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mt-14 space-y-0.5">
                {navItems.map((item) => {
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => { setActivePage(item.id); setMobileMenuOpen(false); }}
                      className={cn(
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition",
                        activePage === item.id ? 'bg-medical-blue/15 text-white border border-medical-blue/25' : 'text-slate-400 hover:bg-white/5'
                      )}
                    >
                      <IconComp className={cn("w-4 h-4", activePage === item.id && "text-medical-blue")} />
                      {item.label}
                    </button>
                  );
                })}
                <button
                  onClick={() => { setActivePage('emergency'); setMobileMenuOpen(false); }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-500 hover:bg-rose-500/10"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Emergency SOS
                </button>
              </div>
              <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{userProfile.name}</p>
                  <p className="text-[10px] text-slate-500 truncate">{userProfile.email}</p>
                </div>
                <button onClick={onLogout} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300" title="Sign Out">
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <main className="flex-1 min-h-screen lg:p-6 p-4 pt-16 lg:pt-6 overflow-x-hidden">
        {/* Top bar for desktop */}
        <div className="hidden lg:flex items-center justify-between mb-6 pb-4 border-b border-white/5">
          <div>
            <h2 className="text-xl font-display font-bold text-white">{currentPageTitle}</h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
        </div>

        {/* Page Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activePage}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
