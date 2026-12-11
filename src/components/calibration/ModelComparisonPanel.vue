<template>
  <div class="comparison-root" v-if="comparison && comparison.models">
    <v-card v-if="!expanded" class="floating-pill elevation-6" rounded="xl">
      <div class="d-flex flex-wrap align-center px-4 py-2 comparison-pill-content">
        <v-icon color="#1d5ad6" class="mr-3">mdi-chart-box-outline</v-icon>
        <div class="mr-4">
          <div class="pill-line-1">
            Selected: <strong>{{ selectedModelName }}</strong>
            <span v-if="selectedRowMetrics" class="mono-num ml-1">
              ({{ selectedRowMetrics.mean_euclidean_error_px }} px)
            </span>
          </div>
          <div class="pill-line-2" v-if="bestModelName">
            Lowest ({{ splitLabel }}):
            <strong class="best-text">{{ bestModelName }}</strong>
            <span v-if="bestRowMetrics" class="mono-num ml-1">
              ({{ bestRowMetrics.mean_euclidean_error_px }} px)
            </span>
          </div>
        </div>
        <v-btn small color="#1d5ad6" dark depressed class="text-none font-weight-semibold px-3" @click="openWindow">
          <v-icon left small>mdi-poll</v-icon>
          Check All {{ comparison.models.length }} Models' Results
        </v-btn>
      </div>
    </v-card>

    <v-card
      v-else
      class="comparison-window elevation-12"
      :style="windowStyle"
      rounded="lg"
    >
      <div
        class="resize-handle resize-tl"
        title="Drag corner to resize"
        @mousedown.prevent="startResize($event, 'tl')"
      >
        <v-icon x-small color="#94a3b8">mdi-resize-top-left</v-icon>
      </div>
      <div
        class="resize-handle resize-br"
        title="Drag corner to resize"
        @mousedown.prevent="startResize($event, 'br')"
      >
        <v-icon x-small color="#94a3b8">mdi-resize-bottom-right</v-icon>
      </div>

      <div
        class="window-header d-flex flex-wrap align-center justify-space-between px-4 py-3"
        @mousedown="startMove"
      >
        <div class="d-flex align-center">
          <v-icon color="#93c5fd" class="mr-2">mdi-drag</v-icon>
          <div>
            <div class="d-flex align-center flex-wrap">
              <span class="window-title">Multi-Model Calibration Results</span>
              <span class="count-pill ml-2">{{ comparison.models.length }} Models</span>
            </div>
            <div class="window-subtitle" v-if="comparison.dataset">
              {{ comparison.dataset.filename }} · {{ comparison.dataset.samples }} samples · {{ comparison.dataset.targets_count }} dots
              <span v-if="comparison.dataset.screen_width">
                ({{ comparison.dataset.screen_width }}×{{ comparison.dataset.screen_height }})
              </span>
            </div>
          </div>
        </div>

        <div class="d-flex align-center flex-wrap mt-2 mt-md-0" @mousedown.stop>
          <v-btn-toggle v-model="activeSplit" mandatory dense class="split-toggle mr-3">
            <v-btn small value="leave_one_point_out" class="text-none">LOPO</v-btn>
            <v-btn small value="stratified_80_20" class="text-none">80/20 Split</v-btn>
          </v-btn-toggle>

          <div class="size-presets mr-2 d-none d-sm-flex" title="Adjust window size">
            <button
              v-for="preset in sizePresets"
              :key="preset.key"
              type="button"
              class="size-btn"
              :class="{ active: activeSizePreset === preset.key }"
              @click="applySizePreset(preset.key)"
            >
              {{ preset.label }}
            </button>
          </div>

          <v-btn icon dark small @click="expanded = false" title="Minimize to bottom bar">
            <v-icon>mdi-chevron-down</v-icon>
          </v-btn>
        </div>
      </div>

      <div class="window-body pa-4 pa-sm-5">
        <v-row dense class="mb-4">
          <v-col cols="12" md="6">
            <div class="kpi-card kpi-selected pa-3 pa-sm-4">
              <div class="d-flex align-center justify-space-between mb-1">
                <span class="kpi-eyebrow selected-eyebrow">SELECTED MODEL (YOUR CHOICE)</span>
                <v-chip v-if="selectedRowMetrics" x-small :color="qualityColor(selectedRowMetrics.quality)" dark class="font-weight-bold">
                  {{ selectedRowMetrics.quality }}
                </v-chip>
              </div>
              <div class="kpi-model-name">{{ selectedModelName }}</div>
              <div v-if="selectedRowMetrics" class="kpi-stats mt-2">
                <div class="kpi-stat">
                  <span class="stat-label">Mean Error</span>
                  <span class="stat-val mono-num">{{ selectedRowMetrics.mean_euclidean_error_px }} px</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">RMSE</span>
                  <span class="stat-val mono-num">{{ selectedRowMetrics.rmse_px }} px</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">Precision</span>
                  <span class="stat-val mono-num">{{ selectedRowMetrics.precision_xy_px }} px</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">Acc@100px</span>
                  <span class="stat-val mono-num">{{ selectedRowMetrics.accuracy_100px_pct }}%</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">Latency</span>
                  <span class="stat-val mono-num">{{ selectedRowMetrics.inference_latency_ms }} ms</span>
                </div>
              </div>
            </div>
          </v-col>

          <v-col cols="12" md="6">
            <div class="kpi-card kpi-best pa-3 pa-sm-4">
              <div class="d-flex align-center justify-space-between mb-1">
                <span class="kpi-eyebrow best-eyebrow">LOWEST ERROR ({{ splitLabel.toUpperCase() }})</span>
                <v-chip v-if="bestRowMetrics" x-small :color="qualityColor(bestRowMetrics.quality)" dark class="font-weight-bold">
                  {{ bestRowMetrics.quality }}
                </v-chip>
              </div>
              <div class="kpi-model-name">{{ bestModelName || 'N/A' }}</div>
              <div v-if="bestRowMetrics" class="kpi-stats mt-2">
                <div class="kpi-stat">
                  <span class="stat-label">Mean Error</span>
                  <span class="stat-val mono-num">{{ bestRowMetrics.mean_euclidean_error_px }} px</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">RMSE</span>
                  <span class="stat-val mono-num">{{ bestRowMetrics.rmse_px }} px</span>
                </div>
                <div class="kpi-stat">
                  <span class="stat-label">Acc@100px</span>
                  <span class="stat-val mono-num">{{ bestRowMetrics.accuracy_100px_pct }}%</span>
                </div>
                <div class="kpi-stat" v-if="errorDeltaVsBest !== null">
                  <span class="stat-label">Difference</span>
                  <span class="stat-val mono-num best-text">
                    {{ errorDeltaVsBest > 0 ? `-${errorDeltaVsBest} px` : 'Best' }}
                  </span>
                </div>
              </div>
            </div>
          </v-col>
        </v-row>

        <div class="toolbar-box pa-3 mb-4">
          <v-row dense align="center">
            <v-col cols="12" sm="4">
              <v-select
                :value="activeCanvasModel"
                :items="modelNamesList"
                label="Canvas Primary Model"
                dense
                outlined
                hide-details
                background-color="white"
                @change="$emit('change-canvas-model', $event)"
              ></v-select>
            </v-col>
            <v-col cols="12" sm="4">
              <v-select
                :value="compareModel"
                :items="compareModelOptions"
                label="Overlay Compare With"
                dense
                outlined
                hide-details
                clearable
                background-color="white"
                @change="$emit('change-compare-model', $event)"
              ></v-select>
            </v-col>
            <v-col cols="12" sm="4" class="d-flex align-center justify-sm-end flex-wrap mt-2 mt-sm-0">
              <v-btn
                small
                outlined
                color="#1d5ad6"
                class="text-none mr-2"
                :disabled="activeCanvasModel === selectedModelName && !compareModel"
                @click="resetCanvasToSelected"
              >
                <v-icon left small>mdi-restore</v-icon>
                Reset
              </v-btn>
              <v-btn
                small
                depressed
                color="#b84a14"
                dark
                class="text-none"
                @click="quickCompareBest"
                v-if="bestModelName && bestModelName !== activeCanvasModel"
              >
                Compare vs Best
              </v-btn>
            </v-col>
          </v-row>

          <div v-if="compareModel" class="d-flex align-center flex-wrap mt-2 legend-row">
            <span class="legend-dot mr-2" style="background: #1565c0;"></span>
            <strong class="mr-4">{{ activeCanvasModel }} (Blue)</strong>
            <span class="legend-dot mr-2" style="background: #d84315;"></span>
            <strong>{{ compareModel }} (Orange)</strong>
          </div>
        </div>

        <v-tabs v-model="activeTab" background-color="transparent" color="#1d5ad6" class="mb-3">
          <v-tab class="text-none font-weight-semibold">All {{ comparison.models.length }} Models</v-tab>
          <v-tab class="text-none font-weight-semibold">Visual Error Bars</v-tab>
          <v-tab class="text-none font-weight-semibold" :disabled="!compareModel">
            Per-Dot Comparison
            <v-chip v-if="compareModel" x-small color="#b84a14" dark class="ml-2">VS</v-chip>
          </v-tab>
        </v-tabs>

        <v-tabs-items v-model="activeTab" class="tab-content-bg">
          <v-tab-item>
            <div class="table-wrap">
              <table class="clean-table">
                <thead>
                  <tr>
                    <th class="col-rank">#</th>
                    <th>Model</th>
                    <th class="num">Mean Err</th>
                    <th class="num">Median</th>
                    <th class="num">RMSE</th>
                    <th class="num">Precision</th>
                    <th class="num">Acc@100px</th>
                    <th class="num">Train (ms)</th>
                    <th class="text-center">Canvas</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, idx) in rankedModels"
                    :key="row.model_name"
                    :class="{
                      'row-selected': row.model_name === selectedModelName,
                      'row-best': row.model_name === bestModelName && row.model_name !== selectedModelName,
                    }"
                  >
                    <td class="col-rank mono-num">{{ idx + 1 }}</td>
                    <td>
                      <div class="model-cell">
                        <span class="model-title">{{ row.model_name }}</span>
                        <span class="family-tag">{{ row.family }}</span>
                        <span v-if="row.model_name === selectedModelName" class="badge-chip badge-selected">SELECTED</span>
                        <span v-if="row.model_name === bestModelName" class="badge-chip badge-best">BEST</span>
                      </div>
                    </td>
                    <td class="num mono-num font-weight-bold">{{ row.metrics.mean_euclidean_error_px }} px</td>
                    <td class="num mono-num">{{ row.metrics.median_error_px }} px</td>
                    <td class="num mono-num">{{ row.metrics.rmse_px }} px</td>
                    <td class="num mono-num">{{ row.metrics.precision_xy_px }} px</td>
                    <td class="num mono-num">{{ row.metrics.accuracy_100px_pct }}%</td>
                    <td class="num mono-num">{{ row.metrics.train_time_ms }}</td>
                    <td class="text-center text-no-wrap">
                      <v-btn
                        x-small
                        depressed
                        :color="activeCanvasModel === row.model_name ? '#1d5ad6' : '#e2e8f0'"
                        :dark="activeCanvasModel === row.model_name"
                        class="text-none mr-1"
                        @click="$emit('change-canvas-model', row.model_name)"
                      >
                        {{ activeCanvasModel === row.model_name ? 'Showing' : 'View' }}
                      </v-btn>
                      <v-btn
                        x-small
                        :outlined="compareModel !== row.model_name"
                        :depressed="compareModel === row.model_name"
                        color="#b84a14"
                        :dark="compareModel === row.model_name"
                        class="text-none"
                        :disabled="row.model_name === activeCanvasModel"
                        @click="toggleCompare(row.model_name)"
                      >
                        {{ compareModel === row.model_name ? 'Overlaying' : 'Compare' }}
                      </v-btn>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </v-tab-item>

          <v-tab-item>
            <div class="pa-2">
              <p class="hint-text mb-3">
                Shorter bar = lower Mean Euclidean Error (px) on <strong>{{ splitLabel }}</strong>.
              </p>
              <div v-for="row in rankedModels" :key="`bar-${row.model_name}`" class="bar-row mb-3">
                <div class="d-flex justify-space-between align-baseline mb-1 flex-wrap">
                  <span class="bar-label">
                    <strong>{{ row.model_name }}</strong>
                    <span v-if="row.model_name === selectedModelName" class="badge-chip badge-selected ml-2">Selected</span>
                    <span v-else-if="row.model_name === bestModelName" class="badge-chip badge-best ml-2">Best</span>
                  </span>
                  <span class="bar-metrics mono-num">
                    <strong>{{ row.metrics.mean_euclidean_error_px }} px</strong>
                    · RMSE {{ row.metrics.rmse_px }} px
                    · Acc@100 {{ row.metrics.accuracy_100px_pct }}%
                  </span>
                </div>
                <div class="bar-track">
                  <div
                    class="bar-fill"
                    :style="{
                      width: `${Math.max(4, (row.metrics.mean_euclidean_error_px / maxErrorForBars) * 100)}%`,
                      backgroundColor: barColor(row.model_name),
                    }"
                  ></div>
                </div>
              </div>
            </div>
          </v-tab-item>

          <v-tab-item>
            <div v-if="compareModel && pointComparisonRows.length" class="table-wrap">
              <p class="hint-text mb-3">
                Comparing <strong>{{ activeCanvasModel }}</strong> vs. <strong>{{ compareModel }}</strong> per target dot ({{ splitLabel }}):
              </p>
              <table class="clean-table">
                <thead>
                  <tr>
                    <th>Target (x, y)</th>
                    <th class="num">{{ activeCanvasModel }}</th>
                    <th class="num">{{ compareModel }}</th>
                    <th class="num">Difference</th>
                    <th class="text-center">Better Model</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(pt, idx) in pointComparisonRows" :key="`pt-${idx}`">
                    <td class="mono-num">({{ pt.target_x }}, {{ pt.target_y }})</td>
                    <td class="num mono-num">{{ pt.primaryErr }} px</td>
                    <td class="num mono-num">{{ pt.compareErr }} px</td>
                    <td class="num mono-num font-weight-bold" :class="pt.delta > 0 ? 'best-text' : 'orange-text'">
                      {{ pt.delta > 0 ? `-${pt.delta}` : `+${Math.abs(pt.delta)}` }} px
                    </td>
                    <td class="text-center">
                      <span
                        class="badge-chip"
                        :class="pt.winner === activeCanvasModel ? 'badge-selected' : 'badge-compare'"
                      >
                        {{ pt.winner }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </v-tab-item>
        </v-tabs-items>
      </div>
    </v-card>
  </div>
</template>

<script>
export default {
  name: "ModelComparisonPanel",
  props: {
    comparison: {
      type: Object,
      default: null,
    },
    activeCanvasModel: {
      type: String,
      default: "Linear Regression",
    },
    compareModel: {
      type: String,
      default: null,
    },
  },
  data() {
    return {
      expanded: false,
      activeSplit: "leave_one_point_out",
      activeTab: 0,
      activeSizePreset: "md",
      sizePresets: [
        { key: "sm", label: "S", width: 720, height: 440 },
        { key: "md", label: "M", width: 980, height: 560 },
        { key: "lg", label: "L", width: 1180, height: 700 },
        { key: "full", label: "Full", width: null, height: null },
      ],
      winWidth: 980,
      winHeight: 560,
      posLeft: null,
      posTop: null,
      interaction: null,
    };
  },
  watch: {
    activeSplit(newSplit) {
      this.$emit("change-split", newSplit);
    },
  },
  beforeDestroy() {
    window.removeEventListener("mousemove", this.onPointerMove);
    window.removeEventListener("mouseup", this.stopInteraction);
  },
  computed: {
    selectedModelName() {
      return this.comparison?.selected_model || "Linear Regression";
    },
    splitLabel() {
      return this.activeSplit === "leave_one_point_out"
        ? "Leave-One-Point-Out"
        : "Stratified 80/20";
    },
    windowStyle() {
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 720;

      if (this.activeSizePreset === "full") {
        return {
          position: "fixed",
          left: "2vw",
          top: "4vh",
          width: "96vw",
          height: "90vh",
          zIndex: 30,
        };
      }

      const w = Math.min(this.winWidth, vw - 24);
      const h = Math.min(this.winHeight, vh - 24);
      const left = this.posLeft !== null ? Math.max(12, Math.min(this.posLeft, vw - w - 12)) : Math.max(12, vw - w - 20);
      const top = this.posTop !== null ? Math.max(12, Math.min(this.posTop, vh - h - 12)) : Math.max(12, vh - h - 20);

      return {
        position: "fixed",
        left: `${left}px`,
        top: `${top}px`,
        width: `${w}px`,
        height: `${h}px`,
        zIndex: 30,
      };
    },
    rankedModels() {
      if (!this.comparison || !this.comparison.models) return [];
      const rows = this.comparison.models
        .map((m) => ({
          ...m,
          metrics: m[this.activeSplit] || m.stratified_80_20,
        }))
        .filter((m) => !!m.metrics);

      return rows.sort(
        (a, b) => a.metrics.mean_euclidean_error_px - b.metrics.mean_euclidean_error_px
      );
    },
    modelNamesList() {
      return this.rankedModels.map((m) => m.model_name);
    },
    compareModelOptions() {
      return this.modelNamesList.filter((name) => name !== this.activeCanvasModel);
    },
    selectedRowMetrics() {
      const found = this.rankedModels.find((r) => r.model_name === this.selectedModelName);
      return found ? found.metrics : null;
    },
    bestModelName() {
      return this.rankedModels.length ? this.rankedModels[0].model_name : null;
    },
    bestRowMetrics() {
      return this.rankedModels.length ? this.rankedModels[0].metrics : null;
    },
    errorDeltaVsBest() {
      if (!this.selectedRowMetrics || !this.bestRowMetrics) return null;
      return Number(
        (
          this.selectedRowMetrics.mean_euclidean_error_px -
          this.bestRowMetrics.mean_euclidean_error_px
        ).toFixed(2)
      );
    },
    maxErrorForBars() {
      if (!this.rankedModels.length) return 100;
      return Math.max(
        ...this.rankedModels.map((r) => r.metrics.mean_euclidean_error_px),
        1
      );
    },
    pointComparisonRows() {
      if (!this.compareModel) return [];
      const primary = this.rankedModels.find((r) => r.model_name === this.activeCanvasModel);
      const secondary = this.rankedModels.find((r) => r.model_name === this.compareModel);
      if (!primary || !secondary) return [];

      const secMap = {};
      (secondary.metrics.points_detail || []).forEach((p) => {
        secMap[`${p.target_x},${p.target_y}`] = p;
      });

      return (primary.metrics.points_detail || []).map((p) => {
        const key = `${p.target_x},${p.target_y}`;
        const sec = secMap[key];
        const pErr = p.mean_error_px;
        const cErr = sec ? sec.mean_error_px : 0;
        const delta = Number((pErr - cErr).toFixed(2));
        return {
          target_x: p.target_x,
          target_y: p.target_y,
          primaryErr: pErr,
          compareErr: cErr,
          delta,
          winner: cErr < pErr ? this.compareModel : this.activeCanvasModel,
        };
      });
    },
  },
  methods: {
    openWindow() {
      this.expanded = true;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (this.posLeft === null) {
        const w = Math.min(this.winWidth, vw - 24);
        const h = Math.min(this.winHeight, vh - 24);
        this.posLeft = Math.max(12, vw - w - 20);
        this.posTop = Math.max(12, vh - h - 20);
      }
    },
    applySizePreset(key) {
      this.activeSizePreset = key;
      const preset = this.sizePresets.find((p) => p.key === key);
      if (!preset || preset.width === null) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      this.winWidth = Math.min(preset.width, vw - 24);
      this.winHeight = Math.min(preset.height, vh - 24);
      this.posLeft = Math.max(12, Math.round((vw - this.winWidth) / 2));
      this.posTop = Math.max(12, Math.round((vh - this.winHeight) / 2));
    },
    startMove(e) {
      if (this.activeSizePreset === "full") return;
      const rect = e.currentTarget.parentElement.getBoundingClientRect();
      this.interaction = {
        type: "move",
        startX: e.clientX,
        startY: e.clientY,
        origLeft: rect.left,
        origTop: rect.top,
      };
      window.addEventListener("mousemove", this.onPointerMove);
      window.addEventListener("mouseup", this.stopInteraction);
    },
    startResize(e, corner) {
      if (this.activeSizePreset === "full") {
        this.activeSizePreset = "custom";
      }
      const rect = e.currentTarget.parentElement.getBoundingClientRect();
      this.interaction = {
        type: "resize",
        corner,
        startX: e.clientX,
        startY: e.clientY,
        origLeft: rect.left,
        origTop: rect.top,
        origWidth: rect.width,
        origHeight: rect.height,
      };
      window.addEventListener("mousemove", this.onPointerMove);
      window.addEventListener("mouseup", this.stopInteraction);
    },
    onPointerMove(e) {
      if (!this.interaction) return;
      const dx = e.clientX - this.interaction.startX;
      const dy = e.clientY - this.interaction.startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (this.interaction.type === "move") {
        this.posLeft = Math.max(8, Math.min(this.interaction.origLeft + dx, vw - this.winWidth - 8));
        this.posTop = Math.max(8, Math.min(this.interaction.origTop + dy, vh - this.winHeight - 8));
        return;
      }

      this.activeSizePreset = "custom";
      const minW = 540;
      const minH = 340;
      if (this.interaction.corner === "br") {
        this.winWidth = Math.max(minW, Math.min(this.interaction.origWidth + dx, vw - this.interaction.origLeft - 12));
        this.winHeight = Math.max(minH, Math.min(this.interaction.origHeight + dy, vh - this.interaction.origTop - 12));
      } else if (this.interaction.corner === "tl") {
        const newW = Math.max(minW, Math.min(this.interaction.origWidth - dx, this.interaction.origLeft + this.interaction.origWidth - 12));
        const newH = Math.max(minH, Math.min(this.interaction.origHeight - dy, this.interaction.origTop + this.interaction.origHeight - 12));
        this.posLeft = this.interaction.origLeft + (this.interaction.origWidth - newW);
        this.posTop = this.interaction.origTop + (this.interaction.origHeight - newH);
        this.winWidth = newW;
        this.winHeight = newH;
      }
    },
    stopInteraction() {
      this.interaction = null;
      window.removeEventListener("mousemove", this.onPointerMove);
      window.removeEventListener("mouseup", this.stopInteraction);
    },
    qualityColor(q) {
      if (q === "Excellent") return "#2e7d32";
      if (q === "Good") return "#558b2f";
      if (q === "Fair") return "#d97706";
      return "#c62828";
    },
    barColor(name) {
      if (name === this.selectedModelName) return "#1d5ad6";
      if (name === this.bestModelName) return "#2e7d32";
      if (name === this.compareModel) return "#b84a14";
      return "#64748b";
    },
    toggleCompare(name) {
      if (this.compareModel === name) {
        this.$emit("change-compare-model", null);
      } else {
        this.$emit("change-compare-model", name);
        this.activeTab = 2;
      }
    },
    resetCanvasToSelected() {
      this.$emit("reset-to-selected");
    },
    quickCompareBest() {
      if (!this.bestModelName) return;
      this.$emit("change-compare-model", this.bestModelName);
      this.activeTab = 2;
    },
  },
};
</script>

<style scoped>
.comparison-root {
  font-family: 'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
  color: #1e2328;
}

.mono-num {
  font-family: 'JetBrains Mono', 'Consolas', monospace;
  font-variant-numeric: tabular-nums;
}

.floating-pill {
  margin-top: 12px;
  background: #faf9f6 !important;
  border: 1px solid #d5d0c5;
}

.comparison-pill-content {
  gap: 8px;
}

.pill-line-1 {
  font-size: 13px;
  color: #1e2328;
}

.pill-line-2 {
  font-size: 12.5px;
  color: #4b5563;
}

.comparison-window {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #faf9f6 !important;
  border: 1px solid #cfc9bc;
}

.window-header {
  background: #1e242c;
  color: #ffffff;
  cursor: move;
  user-select: none;
  border-bottom: 1px solid #2e3642;
}

.window-title {
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: -0.015em;
}

.window-subtitle {
  font-size: 12.5px;
  color: #cbd5e1;
  margin-top: 2px;
}

.count-pill {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(184, 74, 20, 0.25);
  color: #fdba74;
  border: 1px solid rgba(251, 146, 60, 0.4);
}

.split-toggle {
  background: rgba(255, 255, 255, 0.08) !important;
}

.split-toggle .v-btn {
  color: #e2e8f0 !important;
  font-size: 12px !important;
  font-weight: 600;
}

.split-toggle .v-btn--active {
  background: #1d5ad6 !important;
  color: #ffffff !important;
}

.size-presets {
  display: inline-flex;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 6px;
  padding: 2px;
  gap: 2px;
}

.size-btn {
  border: none;
  background: transparent;
  color: #cbd5e1;
  font-family: 'JetBrains Mono', monospace;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 4px;
  cursor: pointer;
}

.size-btn:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.size-btn.active {
  background: #ffffff;
  color: #1e242c;
}

.window-body {
  flex: 1;
  overflow-y: auto;
  background: #f5f3ee;
}

.kpi-card {
  background: #ffffff;
  border: 1px solid #d9d5cb;
  border-radius: 10px;
}

.kpi-selected {
  border-left: 4px solid #1d5ad6;
}

.kpi-best {
  border-left: 4px solid #2e7d32;
}

.kpi-eyebrow {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.selected-eyebrow { color: #1d5ad6; }
.best-eyebrow { color: #2e7d32; }

.kpi-model-name {
  font-size: 17px;
  font-weight: 700;
  color: #1e2328;
}

.kpi-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 14px 20px;
}

.kpi-stat {
  display: flex;
  flex-direction: column;
}

.stat-label {
  font-size: 11.5px;
  color: #6b7280;
}

.stat-val {
  font-size: 14px;
  font-weight: 700;
  color: #1e2328;
}

.toolbar-box {
  background: #ffffff;
  border: 1px solid #d9d5cb;
  border-radius: 10px;
}

.legend-row {
  font-size: 13px;
  color: #374151;
}

.legend-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.tab-content-bg {
  background: #ffffff !important;
  border: 1px solid #d9d5cb;
  border-radius: 10px;
  padding: 12px;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
}

.clean-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.clean-table th {
  text-align: left;
  padding: 11px 12px;
  font-size: 12.5px;
  font-weight: 700;
  color: #374151;
  background: #eeece5;
  border-bottom: 1.5px solid #cfc9bc;
  white-space: nowrap;
}

.clean-table td {
  padding: 10px 12px;
  border-bottom: 1px solid #e7e4dc;
  color: #1e2328;
  vertical-align: middle;
}

.clean-table th.num,
.clean-table td.num {
  text-align: right;
  white-space: nowrap;
}

.col-rank {
  width: 36px;
  color: #6b7280;
}

.model-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.model-title {
  font-weight: 600;
  font-size: 14px;
}

.family-tag {
  font-size: 11.5px;
  color: #6b7280;
}

.badge-chip {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
}

.badge-selected {
  background: #dbeafe;
  color: #1e40af;
}

.badge-best {
  background: #dcfce7;
  color: #166534;
}

.badge-compare {
  background: #ffedd5;
  color: #9a3412;
}

.row-selected {
  background: #eff6ff;
}

.row-best {
  background: #f0fdf4;
}

.best-text { color: #166534; }
.orange-text { color: #b84a14; }

.hint-text {
  font-size: 13.5px;
  color: #4b5563;
}

.bar-label {
  font-size: 13.5px;
  color: #1e2328;
}

.bar-metrics {
  font-size: 13px;
  color: #374151;
}

.bar-track {
  width: 100%;
  height: 11px;
  background: #e5e7eb;
  border-radius: 999px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}

.resize-handle {
  position: absolute;
  width: 20px;
  height: 20px;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
}

.resize-tl {
  top: 2px;
  left: 2px;
  cursor: nwse-resize;
}

.resize-br {
  bottom: 2px;
  right: 2px;
  cursor: nwse-resize;
}
</style>
