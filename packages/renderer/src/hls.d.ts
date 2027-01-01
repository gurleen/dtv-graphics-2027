// The self-contained build: its worker is inside it, so no page has to serve one. It is the light build, which has
// no alternate audio, subtitles or DRM; the streams are silent and carry no captions.
declare module 'hls.js/dist/hls.light.min.js' {
  import Hls from 'hls.js';
  export default Hls;
}
