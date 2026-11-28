export const measurementTypes = {
  weighted: "Sets, reps & weight",
  reps: "Sets & reps",
  timed: "Timed sets",
  duration: "Duration only",
  distance: "Distance"
} as const;
export type MeasurementType = keyof typeof measurementTypes;
export function measurementType(value: unknown, unit?: unknown): MeasurementType {
  if(typeof value === "string" && Object.prototype.hasOwnProperty.call(measurementTypes,value)) return value as MeasurementType;
  return unit === "bodyweight" ? "reps" : "weighted";
}
export const libraryPreviewKey = "eagle-exercise-library-preview-v2";
export type PreviewExercise = {id:string;name:string;category:string|null;default_unit:string|null;description?:string;video_url?:string;measurement_type?:MeasurementType};
export function readPreviewLibrary(): PreviewExercise[] | null {
  try {const raw=localStorage.getItem(libraryPreviewKey);if(!raw)return null;const parsed=JSON.parse(raw);return Array.isArray(parsed.items)&&parsed.items.every((x:PreviewExercise)=>x && typeof x.name==="string" && typeof x.id==="string")?parsed.items:null;} catch{return null;}
}
