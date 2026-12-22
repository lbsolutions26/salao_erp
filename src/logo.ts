const OUTPUT = 512
const MAX_FILE = 8 * 1024 * 1024
const WORKING_EDGE = 2048
const PNG_LIMIT = 720_000

export const LOGO_SIZE = OUTPUT
export const LOGO_ZOOM_MIN = 0.4
/** Curva do selo: 12px num quadro de 36px. O editor usa a mesma. */
export const LOGO_SLOT_RADIUS = 12 / 36
/** Um pixel a mais no selo de 36px, para a curva não raspar a arte. */
const LOGO_FIT_RADIUS = 13 / 36

export type LogoPlacement = {
  zoom: number
  panX: number
  panY: number
}

export type LogoSource = CanvasImageSource & { width: number; height: number }

export function logoOf(value: unknown) {
  const logo = typeof value === 'string' ? value : ''
  return logo.startsWith('data:image/') ? logo : ''
}

export function logoZoomMax(image: { width: number; height: number }) {
  const short = Math.min(image.width, image.height)
  if (!short) return 3
  const coverZoom = Math.max(image.width, image.height) / short
  return Math.max(3, coverZoom * 1.25)
}

export function logoBox(image: { width: number; height: number }, placement: LogoPlacement, frame: number) {
  const contain = Math.min(frame / image.width, frame / image.height)
  const scale = contain * placement.zoom
  const w = image.width * scale
  const h = image.height * scale
  const x = (frame - w) / 2 + placement.panX * frame
  const y = (frame - h) / 2 + placement.panY * frame
  return { x, y, w, h }
}

export function logoClearsRadius(image: { width: number; height: number }, zoom: number, radius: number) {
  const box = logoBox(image, { zoom, panX: 0, panY: 0 }, 1)
  if (box.x < -1e-6 || box.y < -1e-6 || box.x + box.w > 1 + 1e-6 || box.y + box.h > 1 + 1e-6) return false
  if (box.x >= radius - 1e-9 || box.y >= radius - 1e-9) return true
  const dx = box.x - radius
  const dy = box.y - radius
  return dx * dx + dy * dy <= radius * radius + 1e-8
}

export function logoFitZoom(image: { width: number; height: number }) {
  if (!image.width || !image.height) return 1
  if (logoClearsRadius(image, 1, LOGO_FIT_RADIUS)) return 1
  let low = LOGO_ZOOM_MIN
  let high = 1
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2
    if (logoClearsRadius(image, mid, LOGO_FIT_RADIUS)) low = mid
    else high = mid
  }
  return Math.max(LOGO_ZOOM_MIN, Math.floor(low * 100) / 100)
}

export function clampPan(image: { width: number; height: number }, zoom: number, panX: number, panY: number) {
  const box = logoBox(image, { zoom, panX: 0, panY: 0 }, 1)
  const keepX = Math.min(box.w, 1) * 0.2
  const keepY = Math.min(box.h, 1) * 0.2
  const minX = keepX - box.w - (1 - box.w) / 2
  const maxX = 1 - keepX - (1 - box.w) / 2
  const minY = keepY - box.h - (1 - box.h) / 2
  const maxY = 1 - keepY - (1 - box.h) / 2
  return {
    panX: Math.min(maxX, Math.max(minX, panX)),
    panY: Math.min(maxY, Math.max(minY, panY)),
  }
}

export function loadLogoFile(file: File) {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Escolha uma imagem PNG, JPG ou WebP.'))
  if (file.size > MAX_FILE) return Promise.reject(new Error('Essa imagem passa de 8 MB.'))
  return new Promise<LogoSource>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      if (!image.width || !image.height) {
        reject(new Error('Não consegui ler essa imagem.'))
        return
      }
      resolve(workingCopy(image))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não consegui ler essa imagem.'))
    }
    image.src = url
  })
}

function workingCopy(image: HTMLImageElement): LogoSource {
  const edge = Math.max(image.width, image.height)
  if (edge <= WORKING_EDGE) return image
  const scale = WORKING_EDGE / edge
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return image
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function paintLogo(ctx: CanvasRenderingContext2D, image: LogoSource, placement: LogoPlacement) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, OUTPUT, OUTPUT)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const box = logoBox(image, placement, OUTPUT)
  ctx.drawImage(image, box.x, box.y, box.w, box.h)
}

export function exportFramedLogo(image: LogoSource, placement: LogoPlacement) {
  const canvas = document.createElement('canvas')
  canvas.width = OUTPUT
  canvas.height = OUTPUT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não consegui ler essa imagem.')
  paintLogo(ctx, image, placement)
  const pixels = ctx.getImageData(0, 0, OUTPUT, OUTPUT).data
  let transparent = false
  for (let index = 3; index < pixels.length; index += 16) {
    if (pixels[index] < 250) {
      transparent = true
      break
    }
  }
  const png = canvas.toDataURL('image/png')
  if (transparent && png.length < PNG_LIMIT) return png
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, OUTPUT, OUTPUT)
  return canvas.toDataURL('image/jpeg', 0.86)
}
