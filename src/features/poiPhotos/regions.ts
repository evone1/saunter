// Display names for POI region ids (the `regionId` on POI data, e.g. "liu-qiu").
// A label registry only; photos never depend on it. When RegionProfile data
// gains a display name, read it from there and drop this table.
const labels: Record<string, string> = {
  'liu-qiu': '小琉球',
}

export function regionLabel(regionId: string): string {
  return labels[regionId] ?? (regionId === 'other' ? '其他地點' : regionId)
}
