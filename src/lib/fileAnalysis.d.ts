export interface TableColumn {
  name: string;
  type: string;
  nonEmpty: number;
  distinct?: number;
  numeric?: { count: number; min: number; max: number; sum: number | null; mean: number | null };
}

export interface FileAnalysis {
  chunks: Array<[number, number]>;
  index: Uint32Array;
  table?: { rowCount: number; columns: TableColumn[]; samples: string[][] };
  summary?: string;
}

export function analyzeFile(name: string, text: string): FileAnalysis;
