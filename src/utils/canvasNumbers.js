// The first number for a start's canvases (src/ui/skia/canvasNumbers.ts): 1,000 numbers for each
// second, so starts never share any. They have to fit in 32 bits, so they come around every 23 days.
export const firstCanvasNumber = (now) => 1000 + (Math.floor(now / 1000) % 2000000) * 1000
