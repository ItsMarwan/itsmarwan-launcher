'use client';

import { createContext, useContext } from 'react';
import type { DownloadProgress } from '@/lib/download';

export type LauncherStage = 'verifying' | 'picking' | 'preparing' | 'downloading' | 'unlocking' | 'exporting' | 'installing' | 'done' | 'error';
export interface LauncherJob {
  runId: number;
  stage: LauncherStage;
  action: 'export' | 'install';
  projectId?: string;
  busy: boolean;
  progress: DownloadProgress;
  operationLoaded?: number;
  operationTotal?: number;
  message?: string;
  error?: string;
}
export interface LauncherProject { id: string; name: string; layout: string; destination: string }
export interface LauncherDownloads {
  expanded: Record<string, boolean>;
  jobs: Record<string, LauncherJob>;
  projects: LauncherProject[];
  projectRoot: string | null;
  busy: boolean;
  start: (itemId: string, action: 'export' | 'install', project?: string) => void;
  chooseProjects: () => void;
  close: (itemId: string) => void;
}
export const LauncherDownloadsContext = createContext<LauncherDownloads | null>(null);
export const useLauncherDownloads = () => useContext(LauncherDownloadsContext);
