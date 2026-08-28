/**
 * 입력 소스 관리: 웹캠 / 번들 샘플 사진 / 사용자가 올린 사진.
 * 어떤 소스든 { element, w, h, isVideo } 같은 모양으로 통일해 렌더러에 넘긴다.
 */

export const SAMPLES = [
  {
    id: 'studio-standing', label: '스튜디오 정면', file: 'studio-standing.jpg',
    credit: { author: 'Hagataeu', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Lucas_Oliveira_Miranda.jpg' },
  },
  {
    id: 'park-standing', label: '야외 정면', file: 'park-standing.jpg',
    credit: { author: 'Visola Karshibayeva', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Murtazo_Qarshiboyev.jpg' },
  },
  {
    id: 'outdoor-lean', label: '기댄 자세', file: 'outdoor-lean.jpg',
    credit: { author: 'Aitmedia', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Aardra_Padmakumar.jpg' },
  },
  {
    id: 'arms-up', label: '팔 올린 자세', file: 'arms-up.jpg',
    credit: { author: 'Mr.man622', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Ama_Ampofo.jpg' },
  },
  {
    id: 'dress-pose', label: '측면 포즈', file: 'dress-pose.jpg',
    credit: { author: 'Iglidan16', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Siuzanna-77.jpg' },
  },
];

export const sampleById = (id) => SAMPLES.find((x) => x.id === id) ?? SAMPLES[0];

// 이 모듈 위치 기준. 문서 경로가 달라도 (예: /test/*.html) 그대로 동작한다.
const SAMPLE_BASE = new URL('../assets/samples/', import.meta.url);
export const sampleSrc = (id) => new URL(sampleById(id).file, SAMPLE_BASE).href;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'sync';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러오지 못했습니다: ${src}`));
    img.src = src;
  });
}

export class SourceManager {
  /** @param {HTMLVideoElement} video */
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.image = null;
    this.kind = 'none'; // 'webcam' | 'image'
    this.objectUrl = null;
    this.label = '';
  }

  get isVideo() {
    return this.kind === 'webcam';
  }

  get element() {
    return this.kind === 'webcam' ? this.video : this.image;
  }

  get width() {
    if (this.kind === 'webcam') return this.video.videoWidth || 0;
    return this.image?.naturalWidth || 0;
  }

  get height() {
    if (this.kind === 'webcam') return this.video.videoHeight || 0;
    return this.image?.naturalHeight || 0;
  }

  get ready() {
    if (this.kind === 'webcam') return this.video.readyState >= 2 && this.width > 0;
    return !!this.image && this.width > 0;
  }

  stopWebcam() {
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  releaseUpload() {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  async useWebcam() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error('이 브라우저는 카메라 접근을 지원하지 않습니다.'), { code: 'unsupported' });
    }
    this.stopWebcam();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 1280 }, facingMode: 'user' },
        audio: false,
      });
    } catch (err) {
      const code = err?.name === 'NotAllowedError' ? 'denied'
        : err?.name === 'NotFoundError' ? 'nocam' : 'failed';
      throw Object.assign(new Error(err?.message || '카메라를 열 수 없습니다.'), { code });
    }

    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    await new Promise((resolve) => {
      if (this.video.readyState >= 2) return resolve();
      this.video.onloadeddata = () => resolve();
    });

    this.kind = 'webcam';
    this.image = null;
    this.releaseUpload();
    const track = stream.getVideoTracks()[0];
    this.label = track?.label ? `웹캠 · ${this.width}×${this.height}` : '웹캠';
    return this;
  }

  async useSample(id) {
    const img = await loadImage(sampleSrc(id));
    this.stopWebcam();
    this.releaseUpload();
    this.image = img;
    this.kind = 'image';
    const s = SAMPLES.find((x) => x.id === id);
    this.label = `샘플 · ${s?.label ?? id}`;
    return this;
  }

  async useFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('이미지 파일만 올릴 수 있습니다.');
    }
    const url = URL.createObjectURL(file);
    let img;
    try {
      img = await loadImage(url);
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    this.stopWebcam();
    this.releaseUpload();
    this.objectUrl = url;
    this.image = img;
    this.kind = 'image';
    this.label = `업로드 · ${file.name}`;
    return this;
  }

  dispose() {
    this.stopWebcam();
    this.releaseUpload();
    this.image = null;
    this.kind = 'none';
  }
}
