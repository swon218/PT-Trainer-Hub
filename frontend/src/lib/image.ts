/** 긴 변이 max(px) 이하인 JPEG로 줄인다. 사진의 회전 정보는 브라우저가 그릴 때 반영한다. */
export async function shrink(file: Blob, max = 1600): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('사진을 읽을 수 없습니다. JPG나 PNG 사진을 선택해 주세요.'); });
    const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff'; // JPEG에는 투명이 없다
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await toBlob(canvas, 'image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}
export const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('이미지를 만들지 못했습니다. 다시 시도해 주세요.')), type, quality));
