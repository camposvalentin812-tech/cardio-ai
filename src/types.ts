export type Category = 'de-pie' | 'silla' | 'movilidad';
export type Posture = 'standing' | 'seated' | 'any';
export type View = 'front' | 'side';
export type Impact = 'Muy bajo' | 'Bajo' | 'Bajo-moderado';

export interface Exercise {
  id: string;
  number: number;
  name: string;
  category: Category;
  posture: Posture;
  impact: Impact;
  summary: string;
  steps: string[];
  muscles: string[];
  joints: string[];
  commonErrors: string[];
  postureTips: string[];
  softVersion: string;
  views: View[];
  recommendedView: View;
  /** Qué se cuenta como 1 repetición */
  repDefinition: string;
  /** Limitaciones honestas de la detección por cámara para este ejercicio */
  detectionNotes?: string;
}

export interface SessionRecord {
  id: string;
  exerciseId: string;
  exerciseName: string;
  date: string; // ISO
  view: View;
  activeSeconds: number;
  totalAttempts: number;
  correctReps: number;
  incorrectReps: number;
  targetReps: number | null;
  errors: Record<string, number>; // texto del error → cantidad
  observations: string[];
  softMode: boolean;
  completed: boolean;
  simulated?: boolean;
}

export interface Settings {
  voiceEnabled: boolean;
  volume: number; // 0..1
  rate: number; // 0.7..1.3
  voiceURI: string | null;
  modelVariant: 'lite' | 'full';
  maxPoses: number;
  showSkeleton: boolean;
  showAngles: boolean;
  mirror: boolean;
  strictness: 'suave' | 'normal' | 'estricta';
  minVisibility: number;
}

export interface HealthProfile {
  accepted: boolean;
  acceptedAt: string | null;
  heartCondition: boolean;
  professionalAuthorization: boolean;
  otherConditions: boolean;
}
