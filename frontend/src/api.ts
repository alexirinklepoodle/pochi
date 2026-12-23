export interface PinItem {
  id: number;
  file_path: string;
  filename: string;
  width: number;
  height: number;
  colors: string[];
  x: number;
  y: number;
  thumb_url: string;
  image_url: string;
}

export interface IndexResponse {
  total: number;
  newly_embedded: number;
  cached: number;
  skipped: number;
  elapsed_ms: number;
}

export interface MapResponse {
  total: number;
  pins: PinItem[];
}

export interface SearchHit {
  pin: PinItem;
  score: number;
}

export interface SearchResponse {
  results: SearchHit[];
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (typeof data.detail === "string") message = data.detail;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function fetchMap(): Promise<MapResponse> {
  return apiFetch<MapResponse>("/api/map");
}

export function indexFolder(folderPath: string): Promise<IndexResponse> {
  return apiFetch<IndexResponse>("/api/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder_path: folderPath }),
  });
}

export function searchText(query: string, k = 24): Promise<SearchResponse> {
  return apiFetch<SearchResponse>("/api/search/text", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, k }),
  });
}

export function searchImage(imageId: number, k = 24): Promise<SearchResponse> {
  return apiFetch<SearchResponse>("/api/search/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_id: imageId, k }),
  });
}

export interface BlendExtra {
  image_id?: number;
  text?: string;
}

export function searchBlend(params: {
  image_a_id: number;
  image_b_id?: number;
  text_b?: string;
  extras?: BlendExtra[];
  alpha: number;
  k?: number;
}): Promise<SearchResponse> {
  return apiFetch<SearchResponse>("/api/search/blend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ k: 24, ...params }),
  });
}

export function searchColor(hex: string, k = 24): Promise<SearchResponse> {
  const params = new URLSearchParams({ hex, k: String(k) });
  return apiFetch<SearchResponse>(`/api/search/color?${params.toString()}`);
}