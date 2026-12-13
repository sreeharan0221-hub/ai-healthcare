'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FolderLock, Upload, FileText, Trash2, Download,
  RefreshCw, Eye, AlertTriangle, CheckCircle2
} from 'lucide-react';
import { cn } from '@/frontend/lib/utils';
import { logToSplunk } from '@/frontend/lib/splunk-client';

interface SavedVaultItem {
  id: string;
  name: string;
  size: string;
  sizeBytes: number;
  date: string;
  type: string;
  mimeType: string;
  kind: 'file' | 'analyzed_report';
  content?: string;
  dataUrl?: string;
}

interface HealthVaultProps {
  userProfile?: {
    name: string;
    email: string;
  };
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function HealthVault({ userProfile }: HealthVaultProps) {
  const [dragActive, setDragActive] = useState(false);
  const [files, setFiles] = useState<SavedVaultItem[]>([]);
  const [isLoadingVault, setIsLoadingVault] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadVault = async () => {
      if (!userProfile?.email) return;
      setIsLoadingVault(true);
      try {
        const res = await fetch(
          `/api/db?type=vault&email=${encodeURIComponent(userProfile.email)}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as { data?: SavedVaultItem[] | null };
        if (!cancelled && Array.isArray(json.data)) {
          setFiles(json.data);
          if (json.data.length > 0) {
            setActiveFileId(json.data[0].id);
          }
        }
      } catch (err) {
        console.warn('Could not load saved vault documents:', err);
      } finally {
        if (!cancelled) setIsLoadingVault(false);
      }
    };

    loadVault();
    return () => {
      cancelled = true;
    };
  }, [userProfile?.email]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId]
  );

  const formattedReportPreview = useMemo(() => {
    if (!activeFile) return null;
    if (activeFile.content) {
      if (activeFile.kind === 'analyzed_report') {
        try {
          const parsed = JSON.parse(activeFile.content) as {
            name?: string;
            type?: string;
            explanation?: string;
            metrics?: Array<{ name: string; value: string; unit: string; status: string }>;
            recs?: string[];
          };
          const lines = [
            `REPORT: ${parsed.name || activeFile.name} (${parsed.type || 'Lab Report'})`,
            '================================================',
            ...(parsed.metrics || []).map(
              (m) => `• ${m.name}: ${m.value} ${m.unit} [${m.status}]`
            ),
            '',
            `DIAGNOSTIC SUMMARY:\n${parsed.explanation || ''}`,
          ];
          if (parsed.recs?.length) {
            lines.push('', 'ACTION ITEMS:', ...parsed.recs.map((r) => `- ${r}`));
          }
          return lines.join('\n');
        } catch {
          return activeFile.content.slice(0, 8000);
        }
      }
      return activeFile.content.slice(0, 8000);
    }
    return null;
  }, [activeFile]);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      void saveFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      void saveFile(e.target.files[0]);
      e.target.value = '';
    }
  };

  const saveFile = async (file: File) => {
    setStatusError(null);
    setStatusNotice(null);
    setIsSaving(true);

    try {
      const isTextLike =
        file.type.startsWith('text/') ||
        file.type.includes('json') ||
        file.name.endsWith('.json') ||
        file.name.endsWith('.txt') ||
        file.name.endsWith('.csv');

      let content: string | undefined;
      let dataUrl: string | undefined;

      if (isTextLike) {
        content = await file.text();
      } else {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
      }

      const item: SavedVaultItem = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        name: file.name,
        size: formatByteSize(file.size),
        sizeBytes: file.size,
        date: new Date().toISOString().split('T')[0],
        type: file.type.includes('pdf')
          ? 'PDF Report'
          : file.type.startsWith('image/')
            ? 'Clinical Scan'
            : 'Clinical Document',
        mimeType: file.type || 'application/octet-stream',
        kind: 'file',
        ...(content !== undefined ? { content } : {}),
        ...(dataUrl !== undefined ? { dataUrl } : {}),
      };

      if (userProfile?.email) {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'vault',
            email: userProfile.email,
            document: item,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'Failed to save document');
        }
      }

      setFiles((prev) => [item, ...prev]);
      setActiveFileId(item.id);
      setStatusNotice(`Saved "${file.name}" to Health Vault.`);

      logToSplunk('health_vault', {
        action: 'document_saved',
        fileName: file.name,
        fileSize: file.size,
      }, { severity: 'Success' });
    } catch (err: unknown) {
      setStatusError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = (item: SavedVaultItem) => {
    const link = document.createElement('a');
    let objectUrl: string | null = null;

    if (item.dataUrl) {
      link.href = item.dataUrl;
    } else {
      const blob = new Blob([item.content || ''], {
        type: item.mimeType || 'application/json',
      });
      objectUrl = URL.createObjectURL(blob);
      link.href = objectUrl;
    }

    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const deleteFile = async (fileId: string, fileName: string) => {
    setStatusError(null);
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
    if (activeFileId === fileId) {
      setActiveFileId(null);
    }

    if (userProfile?.email) {
      await fetch(
        `/api/db?type=vault&email=${encodeURIComponent(userProfile.email)}&id=${encodeURIComponent(fileId)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }

    logToSplunk('health_vault', {
      action: 'document_deleted',
      documentId: fileId,
      documentName: fileName,
    }, { severity: 'Info' });
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="glass-panel p-6 rounded-2xl relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="absolute -left-20 -top-20 w-60 h-60 bg-marigold-bright/15 rounded-full blur-[90px] pointer-events-none" />
        <div className="z-10">
          <h2 className="text-xl font-display font-bold text-aubergine-deep flex items-center gap-2">
            <FolderLock className="w-5 h-5 text-marigold" />
            Clinical Health Vault
          </h2>
          <p className="text-xs text-aubergine-muted mt-1">
            Store, view, and download your lab reports, prescriptions, and clinical documents directly in MongoDB.
          </p>
        </div>
      </div>

      {statusError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 flex items-center gap-2 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {statusNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left Hand: Upload Dropzone & Saved List */}
        <div className="lg:col-span-3 space-y-6">
          <div className="glass-panel p-6 rounded-2xl space-y-5">
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              className={cn(
                'border-2 border-dashed rounded-xl p-8 text-center transition flex flex-col items-center justify-center cursor-pointer',
                dragActive
                  ? 'border-marigold bg-marigold-soft/40'
                  : 'border-aubergine-deep/15 bg-ice-silver-soft/50 hover:border-marigold/60'
              )}
            >
              <input
                id="vault-upload"
                type="file"
                onChange={handleFileChange}
                className="hidden"
              />
              <label htmlFor="vault-upload" className="cursor-pointer flex flex-col items-center justify-center gap-2.5">
                <div className="w-12 h-12 rounded-full bg-white border border-aubergine-deep/10 flex items-center justify-center text-aubergine">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-aubergine-deep">Drag &amp; drop clinical reports or click to upload</p>
                  <p className="text-[10px] text-aubergine-muted mt-0.5">
                    Saves directly to your account without encryption
                  </p>
                </div>
              </label>
            </div>

            {isSaving && (
              <div className="flex items-center justify-center gap-2 text-xs text-aubergine-muted py-2">
                <RefreshCw className="w-4 h-4 text-marigold animate-spin" />
                <span>Saving report to Health Vault...</span>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[10px] text-aubergine-muted uppercase tracking-widest font-semibold">
                  Saved Reports &amp; Documents ({files.length})
                </p>
                {isLoadingVault && <RefreshCw className="w-3.5 h-3.5 text-aubergine-muted animate-spin" />}
              </div>

              <div className="space-y-2.5">
                {files.map((file) => (
                  <div
                    key={file.id}
                    onClick={() => setActiveFileId(file.id)}
                    className={cn(
                      'p-3.5 rounded-xl border flex items-center justify-between gap-4 text-xs transition duration-200 cursor-pointer',
                      activeFileId === file.id
                        ? 'border-marigold/45 bg-marigold-soft/35'
                        : 'border-aubergine-deep/10 bg-white/60 hover:bg-white/80'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg border border-aubergine-deep/10 text-aubergine bg-ice-silver-soft flex items-center justify-center shrink-0">
                        <FileText className="w-4.5 h-4.5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-aubergine-deep truncate">{file.name}</h4>
                        <p className="text-[10px] text-aubergine-muted mt-0.5">
                          {file.type} · {file.size} · {file.date}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleDownload(file)}
                        className="px-2.5 py-1.5 rounded-lg border border-aubergine-deep/15 bg-white hover:bg-ice-silver-soft text-aubergine-deep text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                        title="Download Document"
                      >
                        <Download className="w-3.5 h-3.5 text-marigold" />
                        Download
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteFile(file.id, file.name)}
                        className="p-1.5 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 rounded-lg text-aubergine-muted hover:text-rose-600 transition cursor-pointer"
                        title="Delete Document"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {!isLoadingVault && files.length === 0 && (
                  <div className="text-center py-10 text-aubergine-muted italic text-xs">
                    No saved reports yet. Upload a document here or save an analyzed report from Report Analyzer.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Hand: Direct Report / Document Viewer */}
        <div className="lg:col-span-2 space-y-6">
          <AnimatePresence mode="wait">
            {activeFile ? (
              <motion.div
                key={activeFile.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="glass-panel p-5 rounded-2xl space-y-4"
              >
                <div className="flex justify-between items-center pb-2 border-b border-aubergine-deep/10">
                  <h3 className="text-xs font-display font-bold text-aubergine-deep uppercase tracking-wider flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-marigold" /> Saved Report Viewer
                  </h3>
                  <span className="text-[10px] font-mono text-aubergine-muted">{activeFile.date}</span>
                </div>

                <div>
                  <p className="text-sm font-bold text-aubergine-deep break-all">{activeFile.name}</p>
                  <p className="text-[10px] text-aubergine-muted mt-0.5">
                    {activeFile.type} · {activeFile.size}
                  </p>
                </div>

                {formattedReportPreview !== null && (
                  <pre className="text-[11px] font-mono text-aubergine-deep bg-ice-silver-soft p-3.5 border border-aubergine-deep/10 rounded-xl leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
                    {formattedReportPreview}
                  </pre>
                )}

                {activeFile.dataUrl && activeFile.mimeType.startsWith('image/') && (
                  <img
                    src={activeFile.dataUrl}
                    alt={activeFile.name}
                    className="w-full max-h-72 object-contain rounded-xl border border-aubergine-deep/10 bg-white"
                  />
                )}

                {activeFile.dataUrl && activeFile.mimeType === 'application/pdf' && (
                  <p className="text-xs text-aubergine-muted">
                    PDF document saved ({activeFile.size}). Click below to download or open it.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => handleDownload(activeFile)}
                  className="btn-medical-primary w-full py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download Report
                </button>
              </motion.div>
            ) : (
              <div className="glass-panel p-6 rounded-2xl text-center py-10 text-aubergine-muted italic text-xs">
                Select a saved report or document to view or download it.
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
