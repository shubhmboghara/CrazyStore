'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { AndroidApp } from '@/lib/appsData';
import { getPromoVideoInfo, normalizeAppRecord } from '@/lib/appUtils';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useToast } from '@/components/Toast';
import {
  Lock,
  Film,
  Upload,
  Trash2,
  Save,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  LogOut,
  Smartphone,
  Sparkles,
} from 'lucide-react';

interface AppFormState {
  originalSlug?: string;
  name: string;
  slug: string;
  tagline: string;
  category: string;
  version: string;
  size: string;
  minAndroid: string;
  badge: string;
  downloadUrl: string;
  githubUrl: string;
  logoUrl: string;
  bannerUrl: string;
  promoVideoUrl: string;
  shortDescription: string;
  fullDescription: string;
  features: string;
  techStack: string;
  screenshotsText: string;
}

const EMPTY_FORM: AppFormState = {
  name: '',
  slug: '',
  tagline: '',
  category: 'Tools & Utilities',
  version: 'v1.0.0',
  size: '15 MB',
  minAndroid: 'Android 8.0 (API 26)+',
  badge: 'Kotlin + Compose',
  downloadUrl: '',
  githubUrl: '',
  logoUrl: '',
  bannerUrl: '',
  promoVideoUrl: '',
  shortDescription: '',
  fullDescription: '',
  features: '',
  techStack: 'Kotlin, Jetpack Compose',
  screenshotsText: '',
};

function appToFormState(app: AndroidApp): AppFormState {
  const screenshotsList = (app.screenshots || [])
    .map((s: any) => (typeof s === 'string' ? s : s?.imageUrl || s?.url || ''))
    .filter(Boolean);

  return {
    originalSlug: app.slug,
    name: app.name || '',
    slug: app.slug || '',
    tagline: app.tagline || '',
    category: app.category || 'Tools & Utilities',
    version: app.version || 'v1.0.0',
    size: app.size || '15 MB',
    minAndroid: app.minAndroid || 'Android 8.0 (API 26)+',
    badge: app.badge || 'Kotlin + Compose',
    downloadUrl: app.downloadUrl || '',
    githubUrl: app.githubUrl || '',
    logoUrl: app.logoUrl || '',
    bannerUrl: app.bannerUrl || '',
    promoVideoUrl: app.promoVideoUrl || '',
    shortDescription: app.shortDescription || '',
    fullDescription: Array.isArray(app.fullDescription) ? app.fullDescription.join('\n\n') : '',
    features: Array.isArray(app.features) ? app.features.join('\n') : '',
    techStack: Array.isArray(app.techStack) ? app.techStack.join(', ') : '',
    screenshotsText: screenshotsList.join('\n'),
  };
}

export function AdminDashboardClient() {
  const { showToast } = useToast();
  const [adminKey, setAdminKey] = useState<string>('');
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');

  const [apps, setApps] = useState<AndroidApp[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState<boolean>(false);
  const [selectedSlug, setSelectedSlug] = useState<string>('__new__');
  const [form, setForm] = useState<AppFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Upload states
  const [videoUploadProgress, setVideoUploadProgress] = useState<number | null>(null);
  const [isUploadingAsset, setIsUploadingAsset] = useState<string | null>(null);

  const loadApps = useCallback(async (selectSlugAfter?: string) => {
    setIsLoadingApps(true);
    try {
      const res = await fetch(`/api/apps?t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data.apps)) {
        const normalized = data.apps.map((a: any) => normalizeAppRecord(a));
        setApps(normalized);
        const targetSlug = selectSlugAfter || (normalized[0]?.slug ?? '__new__');
        const found = normalized.find((a: AndroidApp) => a.slug === targetSlug);
        if (found) {
          setSelectedSlug(found.slug);
          setForm(appToFormState(found));
        } else {
          setSelectedSlug('__new__');
          setForm(EMPTY_FORM);
        }
      }
    } catch {
      showToast('Failed to load apps catalog.', 'error');
    } finally {
      setIsLoadingApps(false);
    }
  }, [showToast]);

  const verifyPasscode = useCallback(async (key: string) => {
    setIsVerifying(true);
    setAuthError('');
    try {
      const res = await fetch('/api/upload', {
        method: 'GET',
        headers: { 'x-admin-key': key },
      });
      if (res.status === 401) {
        setAuthError('Invalid admin passcode.');
        setIsAuthenticated(false);
        sessionStorage.removeItem('crazystore_admin_key');
        return false;
      }
      setAdminKey(key);
      setIsAuthenticated(true);
      sessionStorage.setItem('crazystore_admin_key', key);
      await loadApps();
      return true;
    } catch {
      setAuthError('Could not reach server to verify passcode.');
      return false;
    } finally {
      setIsVerifying(false);
    }
  }, [loadApps]);

  useEffect(() => {
    const saved = sessionStorage.getItem('crazystore_admin_key');
    if (saved) {
      verifyPasscode(saved);
    }
  }, [verifyPasscode]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    await verifyPasscode(passcodeInput.trim());
  };

  const handleLogout = () => {
    sessionStorage.removeItem('crazystore_admin_key');
    setAdminKey('');
    setPasscodeInput('');
    setIsAuthenticated(false);
  };

  const handleSelectApp = (slug: string) => {
    setSelectedSlug(slug);
    if (slug === '__new__') {
      setForm(EMPTY_FORM);
      return;
    }
    const found = apps.find((a) => a.slug === slug);
    if (found) {
      setForm(appToFormState(found));
    }
  };

  /**
   * Uploads a file (video or image) to ImageKit.
   * Uses direct browser-to-ImageKit upload with XHR progress for videos/large files
   * (bypassing Vercel 4.5MB serverless limits), falling back to /api/upload for smaller files.
   */
  const uploadToImageKit = async (
    file: File,
    kind: 'video' | 'logo' | 'banner' | 'screenshot'
  ): Promise<string | null> => {
    if (kind === 'video') {
      setVideoUploadProgress(1);
    } else {
      setIsUploadingAsset(kind);
    }

    try {
      // Try direct client-side upload first (supports up to 100MB videos with progress)
      const authRes = await fetch('/api/upload', {
        method: 'GET',
        headers: { 'x-admin-key': adminKey },
      });

      if (authRes.ok) {
        const auth = await authRes.json();
        const url = await new Promise<string>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload');
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && kind === 'video') {
              const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
              setVideoUploadProgress(pct);
            }
          };
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                const parsed = JSON.parse(xhr.responseText);
                resolve(parsed.url);
              } catch {
                reject(new Error('Invalid response from ImageKit'));
              }
            } else {
              reject(new Error(`ImageKit upload failed (${xhr.status})`));
            }
          };
          xhr.onerror = () => reject(new Error('Network error uploading to ImageKit'));

          const fd = new FormData();
          fd.append('file', file);
          fd.append('fileName', file.name.replace(/[^a-zA-Z0-9.-]/g, '_'));
          fd.append('publicKey', auth.publicKey);
          fd.append('signature', auth.signature);
          fd.append('expire', String(auth.expire));
          fd.append('token', auth.token);
          fd.append('folder', auth.folder || '/android-apps');
          fd.append('useUniqueFileName', 'true');
          xhr.send(fd);
        });

        if (kind === 'video') setVideoUploadProgress(100);
        return url;
      }

      // Fallback to server-side upload route
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Upload failed');
      }
      if (kind === 'video') setVideoUploadProgress(100);
      return data.url;
    } catch (err: any) {
      showToast(err?.message || 'Upload failed. You can also paste a direct video URL.', 'error');
      return null;
    } finally {
      setTimeout(() => setVideoUploadProgress(null), 600);
      setIsUploadingAsset(null);
    }
  };

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 100 * 1024 * 1024) {
      showToast('Video must be 100 MB or smaller.', 'error');
      return;
    }

    const uploadedUrl = await uploadToImageKit(file, 'video');
    if (uploadedUrl) {
      setForm((prev) => ({ ...prev, promoVideoUrl: uploadedUrl }));
      showToast('Promotional video uploaded! Click Save Changes to publish.', 'success');
    }
  };

  const handleImageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'logo' | 'banner' | 'screenshot'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const uploadedUrl = await uploadToImageKit(file, kind);
    if (uploadedUrl) {
      if (kind === 'logo') setForm((p) => ({ ...p, logoUrl: uploadedUrl }));
      if (kind === 'banner') setForm((p) => ({ ...p, bannerUrl: uploadedUrl }));
      if (kind === 'screenshot') {
        setForm((p) => ({
          ...p,
          screenshotsText: p.screenshotsText.trim()
            ? `${p.screenshotsText.trim()}\n${uploadedUrl}`
            : uploadedUrl,
        }));
      }
      showToast(`${kind.charAt(0).toUpperCase() + kind.slice(1)} uploaded!`, 'success');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Application name is required.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const isEditing = selectedSlug !== '__new__' && Boolean(form.originalSlug);
      const screenshots = form.screenshotsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((url, idx) => ({
          id: `screenshot-${idx + 1}`,
          url,
          imageUrl: url,
          title: `Screenshot ${idx + 1}`,
        }));

      const payload: Record<string, any> = {
        ...(isEditing ? { originalSlug: form.originalSlug } : {}),
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        tagline: form.tagline.trim(),
        category: form.category.trim(),
        version: form.version.trim(),
        size: form.size.trim(),
        minAndroid: form.minAndroid.trim(),
        badge: form.badge.trim(),
        downloadUrl: form.downloadUrl.trim(),
        githubUrl: form.githubUrl.trim(),
        logoUrl: form.logoUrl.trim(),
        bannerUrl: form.bannerUrl.trim(),
        promoVideoUrl: form.promoVideoUrl.trim(),
        shortDescription: form.shortDescription.trim(),
        fullDescription: form.fullDescription,
        features: form.features,
        techStack: form.techStack,
        screenshots,
      };

      const res = await fetch('/api/apps', {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save app');
      }

      showToast(data.message || 'Saved successfully!', 'success');
      await loadApps(data.app?.slug || form.slug);
    } catch (err: any) {
      showToast(err?.message || 'Error saving application.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteApp = async () => {
    if (selectedSlug === '__new__' || !form.originalSlug) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/apps?slug=${encodeURIComponent(form.originalSlug)}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': adminKey },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      showToast('App deleted.', 'info');
      await loadApps('__new__');
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete app.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const promoInfo = getPromoVideoInfo(form.promoVideoUrl);

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col text-zinc-100">
      <Navbar />

      <main id="main-content" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {!isAuthenticated ? (
          <div className="max-w-md mx-auto mt-12 bg-zinc-900 border border-zinc-800 rounded-3xl p-8 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mb-5">
              <Lock className="w-6 h-6 text-purple-400" />
            </div>
            <h1 className="text-2xl font-black tracking-tight mb-2">Admin Console</h1>
            <p className="text-sm text-zinc-400 mb-6">
              Enter your admin passcode to manage apps and upload Play Store-style promotional videos.
            </p>
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-passcode" className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                  Admin Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter passcode..."
                  required
                  className="w-full px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-purple-500 focus:outline-none text-sm"
                />
              </div>
              {authError && (
                <div className="flex items-center gap-2 text-xs text-rose-400 bg-rose-950/40 border border-rose-800/50 rounded-xl px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={isVerifying}
                className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 font-bold text-sm text-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>{isVerifying ? 'Verifying...' : 'Unlock Admin Console'}</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-purple-400 uppercase tracking-wider mb-1">
                  <Sparkles className="w-3.5 h-3.5" /> CrazyStore Admin
                </div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight">App &amp; Promo Video Manager</h1>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectApp('__new__')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> New App
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Lock
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* App Selector List */}
              <aside className="lg:col-span-4 space-y-3">
                <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  Catalog ({apps.length})
                </h2>
                {isLoadingApps ? (
                  <div className="p-6 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center gap-2 text-sm text-zinc-400">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading apps...
                  </div>
                ) : (
                  <div className="space-y-2">
                    {apps.map((app) => {
                      const active = selectedSlug === app.slug;
                      const hasPromo = Boolean(app.promoVideoUrl && app.promoVideoUrl.trim() !== '');
                      return (
                        <button
                          key={app.slug}
                          type="button"
                          onClick={() => handleSelectApp(app.slug)}
                          className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            active
                              ? 'bg-purple-950/40 border-purple-500/70 shadow-lg shadow-purple-950/30'
                              : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                              {app.logoUrl ? (
                                <img src={app.logoUrl} alt={app.name} className="w-full h-full object-cover" />
                              ) : (
                                <Smartphone className="w-5 h-5 text-purple-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm truncate">{app.name}</div>
                              <div className="text-xs text-zinc-400 truncate">{app.version} &bull; {app.category}</div>
                            </div>
                          </div>
                          {hasPromo && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-950/70 border border-emerald-800/50 text-emerald-400 text-[10px] font-bold shrink-0 flex items-center gap-1">
                              <Film className="w-3 h-3" /> Video
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* Editor Form */}
              <form onSubmit={handleSave} className="lg:col-span-8 space-y-6">
                {/* Promotional Video Card */}
                <section className="bg-zinc-900 border border-purple-500/30 rounded-3xl p-6 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-purple-600/20 text-purple-400">
                        <Film className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold">Play Store Promotional Video</h2>
                        <p className="text-xs text-zinc-400">
                          Upload an MP4/WebM/MOV trailer (up to 100 MB) or paste a direct video / YouTube URL.
                        </p>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{videoUploadProgress !== null ? `Uploading ${videoUploadProgress}%` : 'Upload Video'}</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg"
                        onChange={handleVideoFileChange}
                        disabled={videoUploadProgress !== null}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {videoUploadProgress !== null && (
                    <div className="w-full bg-zinc-950 rounded-full h-2 overflow-hidden border border-zinc-800">
                      <div
                        className="bg-gradient-to-r from-purple-500 to-indigo-500 h-full transition-all duration-200"
                        style={{ width: `${videoUploadProgress}%` }}
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={form.promoVideoUrl}
                      onChange={(e) => setForm((p) => ({ ...p, promoVideoUrl: e.target.value }))}
                      placeholder="https://ik.imagekit.io/.../promo.mp4 or https://youtube.com/watch?v=..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-purple-500 focus:outline-none text-xs sm:text-sm"
                    />
                    {form.promoVideoUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, promoVideoUrl: '' }))}
                        className="p-2.5 rounded-xl bg-zinc-800 hover:bg-rose-950 hover:text-rose-400 text-zinc-400 transition-colors cursor-pointer"
                        title="Remove promotional video"
                        aria-label="Remove promotional video"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Live Video Preview */}
                  {promoInfo.type !== 'none' && (
                    <div className="rounded-2xl overflow-hidden border border-zinc-800 bg-black aspect-video">
                      {promoInfo.type === 'youtube' ? (
                        <iframe
                          src={promoInfo.embedUrl}
                          title="Promo Video Preview"
                          className="w-full h-full border-0"
                          allowFullScreen
                        />
                      ) : (
                        <video
                          src={promoInfo.src}
                          controls
                          playsInline
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                  )}
                </section>

                {/* Core App Details */}
                <section className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4">
                  <h2 className="text-base font-bold">Application Details</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">App Name *</label>
                      <input
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Slug</label>
                      <input
                        type="text"
                        value={form.slug}
                        onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                        placeholder="auto-generated-from-name"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Tagline</label>
                      <input
                        type="text"
                        value={form.tagline}
                        onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Category</label>
                      <input
                        type="text"
                        value={form.category}
                        onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Version &amp; Size</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={form.version}
                          onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))}
                          placeholder="v1.0.0"
                          className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={form.size}
                          onChange={(e) => setForm((p) => ({ ...p, size: e.target.value }))}
                          placeholder="15 MB"
                          className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-zinc-400 mb-1">APK Download URL</label>
                      <input
                        type="url"
                        value={form.downloadUrl}
                        onChange={(e) => setForm((p) => ({ ...p, downloadUrl: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Logo URL</label>
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={form.logoUrl}
                          onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                          className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs focus:border-purple-500 focus:outline-none"
                        />
                        <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer flex items-center gap-1 shrink-0">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{isUploadingAsset === 'logo' ? '...' : 'Upload'}</span>
                          <input type="file" accept="image/*" onChange={(e) => handleImageFileChange(e, 'logo')} className="sr-only" />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">Banner URL</label>
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={form.bannerUrl}
                          onChange={(e) => setForm((p) => ({ ...p, bannerUrl: e.target.value }))}
                          className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs focus:border-purple-500 focus:outline-none"
                        />
                        <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer flex items-center gap-1 shrink-0">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{isUploadingAsset === 'banner' ? '...' : 'Upload'}</span>
                          <input type="file" accept="image/*" onChange={(e) => handleImageFileChange(e, 'banner')} className="sr-only" />
                        </label>
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-zinc-400">Screenshots (one URL per line)</label>
                        <label className="text-xs text-purple-400 hover:text-purple-300 cursor-pointer font-medium">
                          {isUploadingAsset === 'screenshot' ? 'Uploading...' : '+ Upload Screenshot'}
                          <input type="file" accept="image/*" onChange={(e) => handleImageFileChange(e, 'screenshot')} className="sr-only" />
                        </label>
                      </div>
                      <textarea
                        rows={3}
                        value={form.screenshotsText}
                        onChange={(e) => setForm((p) => ({ ...p, screenshotsText: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </section>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {selectedSlug !== '__new__' && (
                      <>
                        <Link
                          href={`/apps/${selectedSlug}`}
                          target="_blank"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-200 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> View in Store
                        </Link>
                        <button
                          type="button"
                          onClick={handleDeleteApp}
                          disabled={isDeleting}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/50 text-xs font-bold text-rose-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> {isDeleting ? 'Deleting...' : 'Delete'}
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-sm font-bold text-white shadow-lg shadow-purple-900/30 transition-all cursor-pointer"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{selectedSlug === '__new__' ? 'Publish App' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
