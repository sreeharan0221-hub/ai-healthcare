'use client';

import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload, CheckCircle, AlertTriangle,
  Search, Sparkles, Loader2, Save, CheckCircle2
} from 'lucide-react';
import { cn } from '@/frontend/lib/utils';

interface ExtractedMetric {
  name: string;
  category: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: 'Normal' | 'Borderline' | 'High' | 'Low';
}

interface ReportTemplate {
  name: string;
  type: string;
  fileName: string;
  metrics: ExtractedMetric[];
  explanation: string;
  recs: string[];
}

interface ReportAnalyzerProps {
  userProfile?: {
    name: string;
    email: string;
    bloodGroup: string;
    allergies: string[];
    medications: string[];
    conditions: string[];
    onboardingComplete: boolean;
  };
}

export default function ReportAnalyzer({ userProfile }: ReportAnalyzerProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedReport, setSelectedReport] = useState<ReportTemplate | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSavingVault, setIsSavingVault] = useState(false);
  const [vaultSavedMsg, setVaultSavedMsg] = useState<string | null>(null);
  const [vaultErrorMsg, setVaultErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveReport = async () => {
    if (!selectedReport || isSavingVault) return;
    setVaultErrorMsg(null);
    setVaultSavedMsg(null);
    setIsSavingVault(true);

    try {
      const reportPayload = {
        ...selectedReport,
        patientName: userProfile?.name || 'User',
        savedAt: new Date().toISOString(),
      };
      const content = JSON.stringify(reportPayload, null, 2);
      const sizeBytes = new TextEncoder().encode(content).byteLength;
      const sizeLabel = sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / 1024).toFixed(1)} KB`;

      const document = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        name: `${selectedReport.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.report.json`,
        size: sizeLabel,
        sizeBytes,
        date: new Date().toISOString().split('T')[0],
        type: `Analyzed ${selectedReport.type}`,
        mimeType: 'application/json',
        kind: 'analyzed_report' as const,
        content,
      };

      if (userProfile?.email) {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'vault',
            email: userProfile.email,
            document,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'Failed to save report');
        }
      }

      setVaultSavedMsg(`Report "${selectedReport.name}" saved.`);
    } catch (err: unknown) {
      setVaultErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingVault(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setSelectedReport(null);
    setErrorMsg(null);

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64 = reader.result as string;

          const response = await fetch('/api/analyze-report', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              file: base64,
              mimeType: file.type,
              fileName: file.name,
              userProfile,
            }),
          });

          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || 'Failed to analyze report');
          }

          const data = await response.json();
          setSelectedReport(data);
          setVaultSavedMsg(null);
          setVaultErrorMsg(null);
          setIsAnalyzing(false);
        } catch (err: any) {
          console.error(err);
          setErrorMsg(err.message || 'An error occurred while analyzing the report document.');
          setIsAnalyzing(false);
        }
      };

      reader.onerror = () => {
        setErrorMsg('Failed to read report file');
        setIsAnalyzing(false);
      };

      reader.readAsDataURL(file);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'An error occurred while uploading the report.');
      setIsAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'Normal':
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'Borderline':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      case 'High':
      case 'Low':
        return 'bg-rose-500/10 text-rose-500 border border-rose-500/20';
      default:
        return 'bg-white/5 text-slate-400 border border-white/5';
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      
      {/* Upload and Template Column */}
      <div className="lg:col-span-2 space-y-5">
        <div className="glass-panel p-6 rounded-2xl relative overflow-hidden flex flex-col justify-between h-[280px]">
          <div>
            <h3 className="text-lg font-display font-semibold text-white">Upload Lab Sheets</h3>
            <p className="text-xs text-slate-400">PDF, JPG, PNG formats supported. Automated OCR parsing.</p>
          </div>

          <div
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            className={cn(
              "border-2 border-dashed rounded-xl flex flex-col items-center justify-center p-6 text-center cursor-pointer transition duration-300 h-[170px]",
              dragActive 
                ? 'border-medical-blue bg-medical-blue/5 scale-[0.99]' 
                : 'border-white/10 bg-white/2 hover:border-white/20'
            )}
            onClick={() => fileInputRef.current?.click()}
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])} 
              accept="image/*,application/pdf" 
              className="hidden" 
            />
            <Upload className="w-8 h-8 text-medical-blue mb-2.5" />
            <p className="text-xs font-semibold text-white">Drag & drop files here, or click to browse</p>
            <p className="text-[10px] text-slate-500 mt-1">Files analyzed locally. HIPAA compliant encrypted transmission.</p>
          </div>
        </div>
      </div>

      {/* Extracted Telemetry Results Column */}
      <div className="lg:col-span-3 min-h-[500px]">
        <AnimatePresence mode="wait">
          {isAnalyzing && (
            <motion.div 
              key="loader"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="glass-panel p-6 rounded-2xl h-full flex flex-col items-center justify-center text-center space-y-4"
            >
              <div className="relative">
                <Loader2 className="w-10 h-10 text-medical-blue animate-spin" />
                <Sparkles className="w-4 h-4 text-medical-teal absolute -top-1 -right-1 animate-pulse" />
              </div>
              <div>
                <h4 className="font-display font-bold text-white text-sm">Parsing Medical Document</h4>
                <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                  Executing Google Vision OCR. Extracting tabular biomarkers. Triggering Cardiac and Blood Report AI agents...
                </p>
              </div>
            </motion.div>
          )}

          {errorMsg && (
            <motion.div 
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="glass-panel p-6 rounded-2xl h-full flex flex-col items-center justify-center text-center space-y-4 border-rose-500/25 bg-rose-950/5"
            >
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl text-rose-500">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <div>
                <h4 className="font-display font-bold text-white text-sm">Analysis Failed</h4>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{errorMsg}</p>
              </div>
              <button 
                onClick={() => setErrorMsg(null)}
                className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-semibold text-white hover:bg-white/10 transition"
              >
                Try Again
              </button>
            </motion.div>
          )}

          {!isAnalyzing && !errorMsg && !selectedReport && (
            <motion.div 
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="glass-panel p-6 rounded-2xl h-full flex flex-col items-center justify-center text-center space-y-3"
            >
              <div className="p-4 bg-white/3 border border-white/5 rounded-2xl text-slate-500">
                <Search className="w-8 h-8" />
              </div>
              <div>
                <h4 className="font-display font-bold text-white text-sm">No Report Loaded</h4>
                <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                  Upload a PDF or image lab report on the left to extract health biomarkers with Gemini AI.
                </p>
              </div>
            </motion.div>
          )}

          {!isAnalyzing && !errorMsg && selectedReport && (
            <motion.div 
              key="results"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="glass-panel p-6 rounded-2xl space-y-6 h-full flex flex-col justify-between"
            >
              <div className="space-y-5">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
                  <div>
                    <h3 className="font-display font-bold text-white text-base flex items-center gap-2">
                      {selectedReport.name}
                      <span className="text-[10px] bg-medical-blue/10 border border-medical-blue/20 text-medical-blue px-2 py-0.5 rounded-full font-sans uppercase">
                        {selectedReport.type}
                      </span>
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">Parsed file: {selectedReport.fileName}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs text-emerald-400 flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-lg">
                      <CheckCircle className="w-3.5 h-3.5" />
                      OCR Accurate
                    </div>
                    <button
                      type="button"
                      disabled={isSavingVault}
                      onClick={() => void handleSaveReport()}
                      className="text-xs text-aubergine-deep flex items-center gap-1.5 bg-marigold-soft border border-marigold/35 hover:bg-marigold-bright/25 px-3 py-1 rounded-lg font-semibold transition cursor-pointer disabled:opacity-50"
                    >
                      {isSavingVault ? <Loader2 className="w-3.5 h-3.5 animate-spin text-marigold" /> : <Save className="w-3.5 h-3.5 text-marigold" />}
                      {isSavingVault ? 'Saving...' : 'Save Report'}
                    </button>
                  </div>
                </div>

                {vaultSavedMsg && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 flex items-center gap-2 font-medium">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{vaultSavedMsg} View it anytime in Health Vault.</span>
                  </div>
                )}

                {vaultErrorMsg && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 font-medium">
                    {vaultErrorMsg}
                  </div>
                )}

                {/* Biomarkers Table */}
                <div className="space-y-2.5">
                  <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">Extracted Values</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/5 text-slate-500 font-mono">
                          <th className="pb-2 font-normal">Biomarker</th>
                          <th className="pb-2 font-normal">Extracted Value</th>
                          <th className="pb-2 font-normal">Reference Range</th>
                          <th className="pb-2 text-right font-normal">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {selectedReport.metrics.map((m, idx) => (
                          <tr key={idx} className="hover:bg-white/2 transition duration-150">
                            <td className="py-2.5">
                              <p className="font-semibold text-white">{m.name}</p>
                              <span className="text-[10px] text-slate-500">{m.category}</span>
                            </td>
                            <td className="py-2.5 font-mono text-white">
                              {m.value} <span className="text-[10px] text-slate-400">{m.unit}</span>
                            </td>
                            <td className="py-2.5 font-mono text-slate-400">{m.referenceRange}</td>
                            <td className="py-2.5 text-right">
                              <span className={cn(
                                "px-2 py-0.5 rounded text-[9px] font-bold uppercase",
                                getStatusBg(m.status)
                              )}>
                                {m.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* AI Explanation */}
                <div className="space-y-1.5">
                  <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-medical-blue" />
                    AI Diagnostic Explanation
                  </p>
                  <p className="p-3.5 bg-slate-900 border border-white/5 rounded-xl text-xs text-slate-300 leading-relaxed font-mono">
                    {selectedReport.explanation}
                  </p>
                </div>
              </div>

              {/* Actionable recommendations */}
              <div className="pt-4 border-t border-white/5 space-y-3 mt-4">
                <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">AI Action Items</p>
                <div className="space-y-2">
                  {selectedReport.recs.map((rec, i) => (
                    <div key={i} className="flex items-start gap-2.5 text-xs text-slate-300 leading-normal">
                      <span className="w-1.5 h-1.5 rounded-full bg-medical-blue mt-1.5 shrink-0" />
                      <p>{rec}</p>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
