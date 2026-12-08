const SIZE = 256
const MAX_FILE = 8 * 1024 * 1024

export function logoOf(value: unknown) {
  const logo = typeof value === 'string' ? value : ''
  return logo.startsWith('data:image/') ? logo : ''
}

export function fitLogo(file: File) {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Escolha uma imagem PNG, JPG ou WebP.'))
  if (file.size > MAX_FILE) return Promise.reject(new Error('Essa imagem passa de 8 MB.'))
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      if (!image.width || !image.height) {
        reject(new Error('Não consegui ler essa imagem.'))
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = SIZE
      canvas.height = SIZE
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Não consegui ler essa imagem.'))
        return
      }
      const scale = Math.max(SIZE / image.width, SIZE / image.height)
      const width = image.width * scale
      const height = image.height * scale
      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height)
      const pixels = ctx.getImageData(0, 0, SIZE, SIZE).data
      let transparent = false
      for (let index = 3; index < pixels.length; index += 16) {
        if (pixels[index] < 250) {
          transparent = true
          break
        }
      }
      const png = canvas.toDataURL('image/png')
      if (transparent && png.length < 180_000) {
        resolve(png)
        return
      }
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, SIZE, SIZE)
      resolve(canvas.toDataURL('image/jpeg', 0.86))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Não consegui ler essa imagem.'))
    }
    image.src = url
  })
}
