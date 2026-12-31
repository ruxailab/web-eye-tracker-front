<template>
  <div class="live-gaze-root">
    <video ref="videoEl" autoplay playsinline muted class="hidden-video"></video>
    <canvas ref="traceCanvas" class="trace-canvas"></canvas>

    <v-card class="control-bar elevation-8" rounded="lg">
      <div class="d-flex flex-wrap align-center px-3 py-2" style="gap: 10px;">
        <v-chip small :color="statusColor" dark class="font-weight-medium">
          <v-icon left x-small>mdi-record-circle</v-icon>
          {{ statusText }}
        </v-chip>

        <v-select
          v-if="!finished || recordedModels.length"
          v-model="currentModel"
          :items="finished ? recordedModels : availableModels"
          :label="finished ? 'Heatmap model' : 'Live Model'"
          dense
          outlined
          hide-details
          style="min-width: 210px; max-width: 240px;"
        ></v-select>

        <template v-if="!finished">
        <v-btn-toggle v-model="visualMode" mandatory dense>
          <v-btn small value="both" class="text-none">Both</v-btn>
          <v-btn small value="trail" class="text-none">Trail</v-btn>
          <v-btn small value="heatmap" class="text-none">Heatmap</v-btn>
        </v-btn-toggle>

        <v-btn
          small
          :outlined="!showTargets"
          :depressed="showTargets"
          color="teal darken-1"
          :dark="showTargets"
          class="text-none"
          @click="showTargets = !showTargets"
        >
          3x3 Targets
        </v-btn>

        <div class="d-flex align-center" style="min-width: 150px;">
          <span class="caption mr-2">Smooth</span>
          <v-slider
            v-model="smoothing"
            min="0.1"
            max="0.85"
            step="0.05"
            hide-details
            dense
          ></v-slider>
        </div>

        <v-btn small outlined color="grey darken-1" class="text-none" @click="clearVisuals">
          Clear live view
        </v-btn>
        <v-btn small color="primary" :disabled="!running" @click="finishRecording">Finish recording</v-btn>
        </template>
        <span v-if="finished && bounds">
          Gaze range (viewport): X {{ Math.round(bounds.minX * 100) }}–{{ Math.round(bounds.maxX * 100) }}%,
          Y {{ Math.round(bounds.minY * 100) }}–{{ Math.round(bounds.maxY * 100) }}%
        </span>
        <v-btn small depressed color="error" dark class="text-none" @click="$emit('close')">
          Close
        </v-btn>
      </div>
    </v-card>
  </div>
</template>

<script>
import * as tf from "@tensorflow/tfjs-core";
import "@tensorflow/tfjs-backend-webgl";
const faceLandmarksDetection = require("@tensorflow-models/face-landmarks-detection");

const GRID_COLS = 64;
const GRID_ROWS = 40;
const LIVE_WINDOW_MS = 1000;

export default {
  name: "LiveGazeOverlay",
  props: {
    livePredictors: {
      type: Object,
      default: () => ({}),
    },
    initialModel: {
      type: String,
      default: "Ridge Regression",
    },
    datasetInfo: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      currentModel: this.initialModel,
      visualMode: "both",
      showTargets: true,
      smoothing: 0.3,
      detector: null,
      stream: null,
      rafId: null,
      running: false,
      statusText: "Starting camera...",
      statusColor: "amber darken-2",
      smoothX: null,
      smoothY: null,
      velX: 0,
      velY: 0,
      targetX: null,
      targetY: null,
      trail: [],
      finished: false,
      recent: [],
      recordings: {},
    };
  },
  computed: {
    recordedModels() {
      return Object.keys(this.recordings);
    },
    bounds() {
      return this.recordings[this.currentModel]?.bounds;
    },
    availableModels() {
      return Object.keys(this.livePredictors || {});
    },
  },
  watch: {
    currentModel() {
      this.clearVisuals();
      if (this.finished) this.drawFrame();
    },
    availableModels: {
      immediate: true,
      handler(list) {
        if (list.length && !list.includes(this.currentModel)) {
          this.currentModel = list.includes("Ridge Regression")
            ? "Ridge Regression"
            : list[0];
        }
      },
    },
  },
  async mounted() {
    this.initCanvases();
    window.addEventListener("resize", this.initCanvases);
    await this.startTracking();
  },
  beforeDestroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
    }
    window.removeEventListener("resize", this.initCanvases);
  },
  methods: {
    initCanvases() {
      const canvas = this.$refs.traceCanvas;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;

      if (this.finished) this.drawFrame();
    },
    clearVisuals() {
      this.trail = [];
      this.recent = [];
      this.targetX = this.targetY = this.smoothX = this.smoothY = null;
    },
    recordSample(pt) {
      const x = Math.min(1, Math.max(0, pt.x / window.innerWidth));
      const y = Math.min(1, Math.max(0, pt.y / window.innerHeight));
      this.recent.push({ x, y, time: performance.now() });
      const col = Math.min(GRID_COLS - 1, Math.floor(x * GRID_COLS));
      const row = Math.min(GRID_ROWS - 1, Math.floor(y * GRID_ROWS));
      if (!this.recordings[this.currentModel]) {
        this.$set(this.recordings, this.currentModel, {
          density: new Uint32Array(GRID_COLS * GRID_ROWS),
          peak: 0,
          bounds: { minX: x, maxX: x, minY: y, maxY: y },
        });
      }
      const recording = this.recordings[this.currentModel];
      recording.peak = Math.max(recording.peak, ++recording.density[row * GRID_COLS + col]);
      this.bounds.minX = Math.min(this.bounds.minX, x);
      this.bounds.maxX = Math.max(this.bounds.maxX, x);
      this.bounds.minY = Math.min(this.bounds.minY, y);
      this.bounds.maxY = Math.max(this.bounds.maxY, y);
    },
    finishRecording() {
      this.running = false;
      cancelAnimationFrame(this.rafId);
      if (this.stream) this.stream.getTracks().forEach(track => track.stop());
      this.clearVisuals();
      if (!this.bounds && this.recordedModels.length) this.currentModel = this.recordedModels[0];
      this.finished = true;
      this.statusText = this.bounds ? "Full recording heatmap" : "No gaze samples recorded";
      this.drawFrame();
    },
    async startTracking() {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        });
        const video = this.$refs.videoEl;
        video.srcObject = this.stream;
        await new Promise((resolve) => {
          video.onloadedmetadata = () => resolve();
        });
        await video.play();
        // The TFJS FaceMesh runtime reads the element dimensions for landmark projection.
        video.width = video.videoWidth;
        video.height = video.videoHeight;

        this.statusText = "Loading FaceMesh...";
        await tf.setBackend("webgl").catch(() => {});
        await tf.ready();
        this.detector = await faceLandmarksDetection.createDetector(
          faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
          { runtime: "tfjs", maxFaces: 1, refineLandmarks: true }
        );

        this.running = true;
        this.statusText = "Live Tracing";
        this.statusColor = "success";
        this.detectLoop();
        this.renderLoop();
      } catch (err) {
        console.error("LiveGazeOverlay error:", err);
        this.statusText = "Camera/Model Error";
        this.statusColor = "error";
      }
    },
    polyDeg2(z) {
      const out = z.slice();
      for (let i = 0; i < z.length; i++) {
        for (let j = i; j < z.length; j++) {
          out.push(z[i] * z[j]);
        }
      }
      return out;
    },
    evalAxis(raw, axisSpec, usePoly) {
      const z = raw.map((v, i) => (v - axisSpec.mean[i]) / (axisSpec.scale[i] || 1));
      const feats = usePoly ? this.polyDeg2(z) : z;
      let sum = axisSpec.intercept;
      for (let i = 0; i < feats.length; i++) {
        sum += feats[i] * axisSpec.coef[i];
      }
      return sum;
    },
    predictFromKeypoints(kp) {
      const spec = this.livePredictors[this.currentModel];
      if (!spec) return null;

      const leftIris = kp[468];
      const rightIris = kp[473];
      if (!leftIris || !rightIris) return null;

      let rawX = null;
      let rawY = null;

      if (spec.mode === "norm_pose") {
        const lIn = kp[362];
        const lOut = kp[263];
        const rOut = kp[33];
        const rIn = kp[133];
        const nose = kp[1];
        if (!lIn || !lOut || !rOut || !rIn || !nose) return null;

        const lWidth = Math.hypot(lOut.x - lIn.x, lOut.y - lIn.y) || 1;
        const rWidth = Math.hypot(rIn.x - rOut.x, rIn.y - rOut.y) || 1;
        const nlx = (leftIris.x - (lIn.x + lOut.x) / 2) / lWidth;
        const nly = (leftIris.y - (lIn.y + lOut.y) / 2) / lWidth;
        const nrx = (rightIris.x - (rOut.x + rIn.x) / 2) / rWidth;
        const nry = (rightIris.y - (rOut.y + rIn.y) / 2) / rWidth;

        const eyeMidX = (rOut.x + lOut.x) / 2;
        const eyeMidY = (rOut.y + lOut.y) / 2;
        const interOcular = Math.hypot(lOut.x - rOut.x, lOut.y - rOut.y) || 1;
        const yaw = (nose.x - eyeMidX) / interOcular;
        const pitch = (nose.y - eyeMidY) / interOcular;
        const roll = Math.atan2(lOut.y - rOut.y, lOut.x - rOut.x);

        rawX = [nlx, nrx, nlx - nrx, yaw, pitch, roll];
        rawY = [nly, nry, nly - nry, yaw, pitch, roll];
      } else {
        const ref = spec.ref_stats || {};
        const meanX = (leftIris.x + rightIris.x) / 2;
        const diffX = leftIris.x - rightIris.x;
        const meanY = (leftIris.y + rightIris.y) / 2;
        const diffY = leftIris.y - rightIris.y;
        const yScale = ref.iris_y_scale || 1;
        rawX = [diffX, meanX - (ref.ref_mean_x || 0)];
        rawY = [diffY / yScale, (meanY - (ref.ref_mean_y || 0)) / yScale];
      }

      let px = this.evalAxis(rawX, spec.x, spec.use_poly);
      let py = this.evalAxis(rawY, spec.y, spec.use_poly);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;

      if (this.datasetInfo && this.datasetInfo.screen_width && this.datasetInfo.screen_height) {
        px *= window.innerWidth / this.datasetInfo.screen_width;
        py *= window.innerHeight / this.datasetInfo.screen_height;
      }

      px = Math.max(0, Math.min(window.innerWidth, px));
      py = Math.max(0, Math.min(window.innerHeight, py));
      return { x: px, y: py };
    },
    stampHeat(ctx, x, y, opacity, hue) {
      const r = 48;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `hsla(${hue}, 100%, 55%, ${opacity})`);
      grad.addColorStop(1, `hsla(${hue}, 100%, 55%, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    },
    drawFrame() {
      const canvas = this.$refs.traceCanvas;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);

      if (this.finished) {
        const recording = this.recordings[this.currentModel];
        if (!recording) return;
        recording.density.forEach((count, i) => {
          if (!count) return;
          const intensity = count / recording.peak;
          this.stampHeat(ctx, ((i % GRID_COLS) + 0.5) * w / GRID_COLS,
            (Math.floor(i / GRID_COLS) + 0.5) * h / GRID_ROWS,
            0.25 + 0.7 * intensity, 220 * (1 - intensity));
        });
        return;
      }
      if (this.showTargets) {
        const cols = [0.15, 0.5, 0.85];
        const rows = [0.18, 0.5, 0.82];
        rows.forEach((ry) => {
          cols.forEach((rx) => {
            const tx = rx * w;
            const ty = ry * h;
            const hit =
              this.smoothX !== null &&
              Math.hypot(this.smoothX - tx, this.smoothY - ty) < 85;
            ctx.beginPath();
            ctx.arc(tx, ty, hit ? 38 : 28, 0, Math.PI * 2);
            ctx.fillStyle = hit ? "rgba(16, 185, 129, 0.28)" : "rgba(148, 163, 184, 0.1)";
            ctx.fill();
            ctx.lineWidth = hit ? 2.5 : 1;
            ctx.strokeStyle = hit ? "#10b981" : "rgba(148, 163, 184, 0.35)";
            ctx.stroke();
          });
        });
      }

      if (this.visualMode === "heatmap" || this.visualMode === "both") {
        const now = performance.now();
        this.recent.forEach(p => this.stampHeat(ctx, p.x * w, p.y * h,
          0.35 * Math.max(0, 1 - (now - p.time) / LIVE_WINDOW_MS), 12));
      }

      if ((this.visualMode === "trail" || this.visualMode === "both") && this.trail.length > 2) {
        for (let i = 1; i < this.trail.length - 1; i++) {
          const p0 = this.trail[i];
          const p1 = this.trail[i + 1];
          const midX = (p0.x + p1.x) / 2;
          const midY = (p0.y + p1.y) / 2;
          const alpha = i / this.trail.length;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
          ctx.strokeStyle = `rgba(96, 165, 250, ${alpha * 0.85})`;
          ctx.lineWidth = 2 + alpha * 6;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        }
      }

      if (this.smoothX !== null && this.smoothY !== null) {
        ctx.beginPath();
        ctx.arc(this.smoothX, this.smoothY, 16, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(this.smoothX, this.smoothY, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#38bdf8";
        ctx.fill();
      }
    },
    async detectLoop() {
      const video = this.$refs.videoEl;
      while (this.running) {
        if (this.detector && video && video.readyState >= 2) {
          try {
            const faces = await this.detector.estimateFaces(video);
            if (!this.running) return;
            if (!faces || faces.length === 0) {
              this.statusText = "No face";
              this.statusColor = "amber darken-2";
            } else if (!faces[0].keypoints) {
              this.statusText = "No keypoints";
              this.statusColor = "amber darken-2";
            } else {
              const pt = this.predictFromKeypoints(faces[0].keypoints);
              if (pt) {
                this.recordSample(pt);
                this.targetX = pt.x;
                this.targetY = pt.y;
                this.statusText = `Live (${Math.round(pt.x)}, ${Math.round(pt.y)})`;
                this.statusColor = "success";
              } else {
                this.statusText = "Pred null/NaN";
                this.statusColor = "error";
              }
            }
          } catch (e) {
            if (!this.running) return;
            console.warn("Live trace frame skip:", e);
            this.statusText = "Detect err";
            this.statusColor = "error";
          }
        }
        await new Promise((r) => setTimeout(r, 16));
      }
    },
    renderLoop() {
      if (!this.running) return;
      const cutoff = performance.now() - LIVE_WINDOW_MS;
      while (this.recent.length && this.recent[0].time <= cutoff) this.recent.shift();
      if (!this.recent.length && this.targetX !== null) this.clearVisuals();
      if (this.targetX !== null && this.targetY !== null) {
        if (this.smoothX === null) {
          this.smoothX = this.targetX;
          this.smoothY = this.targetY;
          this.velX = 0;
          this.velY = 0;
        } else {
          const stiffness = 0.08 + Number(this.smoothing) * 0.25;
          const damping = 0.72;
          this.velX = (this.velX + (this.targetX - this.smoothX) * stiffness) * damping;
          this.velY = (this.velY + (this.targetY - this.smoothY) * stiffness) * damping;
          this.smoothX += this.velX;
          this.smoothY += this.velY;
        }
        this.trail.push({ x: this.smoothX, y: this.smoothY });
        if (this.trail.length > 30) this.trail.shift();

      }
      this.drawFrame();
      this.rafId = requestAnimationFrame(this.renderLoop);
    },
  },
};
</script>

<style scoped>
.live-gaze-root {
  position: fixed;
  inset: 0;
  z-index: 60;
}

.hidden-video {
  position: fixed;
  left: -9999px;
  top: 0;
  width: 640px;
  height: 480px;
  opacity: 0;
  pointer-events: none;
}

.trace-canvas {
  width: 100%;
  height: 100%;
  display: block;
}

.control-bar {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 65;
  background: rgba(255, 255, 255, 0.95) !important;
}
</style>
