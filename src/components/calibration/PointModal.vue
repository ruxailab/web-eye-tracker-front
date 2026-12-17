<template>
    <v-dialog v-model="auxDialog" max-width="450px" scrollable>
        <v-card>
            <v-card-title class="headline d-flex justify-space-between align-center py-3">
                <span>Point {{ pointNumber + 1 }}</span>
                <v-chip v-if="selected" color="primary" small>
                    <v-icon small left>mdi-checkbox-marked-circle</v-icon>
                    SELECTED
                </v-chip>
            </v-card-title>
            <v-divider></v-divider>
            <v-card-text class="modal-content">
                <v-container>
                    <dl class="point-metrics">
                        <div class="point-metric">
                            <dt>Position (x, y) in px:</dt>
                            <dd>({{ x }}, {{ y }})</dd>
                        </div>
                        <div class="point-metric">
                            <dt>Mean error:</dt>
                            <dd>{{ accuracyDisplay }}</dd>
                            <dd class="metric-description text-caption">Average distance from predictions to the target. Lower is better.</dd>
                        </div>
                        <div class="point-metric">
                            <dt>Spread (SD):</dt>
                            <dd>{{ precisionDisplay }}</dd>
                            <dd class="metric-description text-caption">Average standard deviation across X and Y. Lower means more consistent predictions.</dd>
                        </div>
                    </dl>

                    <v-divider class="my-2"></v-divider>

                    <section v-if="hasPredictionData" class="sample-statistics" aria-labelledby="sample-statistics-heading">
                        <h3 id="sample-statistics-heading" class="text-subtitle-2 mb-2">Sample Statistics</h3>
                        <dl class="sample-statistics-list">
                            <div class="sample-statistic">
                                <dt>Total Samples:</dt>
                                <dd>{{ totalSamples }}</dd>
                            </div>
                            <div class="sample-statistic">
                                <dt>Within Threshold ({{ threshold }} px):</dt>
                                <dd>{{ samplesWithinThreshold }}/{{ totalSamples }} ({{ thresholdPercentage }}%)</dd>
                                <dd class="sample-progress">
                                    <v-progress-linear
                                        :value="parseFloat(thresholdPercentage)"
                                        color="primary"
                                        height="8"
                                        rounded
                                    ></v-progress-linear>
                                </dd>
                            </div>
                            <div class="sample-statistic">
                                <dt>Centroid Offset (within threshold):</dt>
                                <dd>{{ centroidDistance }}</dd>
                            </div>
                            <div class="sample-statistic">
                                <dt>Distance Range:</dt>
                                <dd>{{ minDistance }} - {{ maxDistance }} px</dd>
                            </div>
                        </dl>
                    </section>

                    <!-- Scatter Plot Visualization -->
                    <v-divider class="my-2" v-if="hasPredictionData"></v-divider>
                    <v-row v-if="hasPredictionData">
                        <v-col cols="12" class="text-center py-2">
                            <div class="font-weight-bold mb-2">Prediction Distribution</div>
                            <div class="scatter-container">
                                <canvas ref="scatterCanvas" width="200" height="200"></canvas>
                            </div>
                            <ul class="legend mt-2">
                                <li class="legend-item">
                                    <v-icon x-small color="orange" aria-hidden="true">mdi-circle</v-icon>
                                    <span><strong>Within:</strong> Predictions at or within the distance threshold.</span>
                                </li>
                                <li class="legend-item">
                                    <v-icon x-small color="blue" aria-hidden="true">mdi-circle</v-icon>
                                    <span><strong>Outside:</strong> Predictions beyond the distance threshold.</span>
                                </li>
                                <li class="legend-item">
                                    <v-icon x-small color="green" aria-hidden="true">mdi-circle</v-icon>
                                    <span><strong>Centroid:</strong> Mean position of predictions within the threshold, when available.</span>
                                </li>
                                <li class="legend-item">
                                    <v-icon x-small color="black" aria-hidden="true">mdi-plus</v-icon>
                                    <span><strong>Target:</strong> The calibration point the user was asked to look at.</span>
                                </li>
                                <li class="legend-item">
                                    <span class="legend-threshold" aria-hidden="true"></span>
                                    <span><strong>Dashed circle:</strong> The distance threshold around the target.</span>
                                </li>
                            </ul>
                        </v-col>
                    </v-row>
                </v-container>
            </v-card-text>
            <v-divider></v-divider>
            <v-card-actions class="py-3">
                <v-spacer></v-spacer>
                <v-btn color="blue darken-1" text @click="select">{{ selected ? 'unselect' : 'select' }}</v-btn>
                <v-btn color="blue darken-1" text @click="auxDialog = false">close</v-btn>
                <v-spacer></v-spacer>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
  

<script>
function formatMetric(value) {
    if (value == null || (typeof value === 'string' && !value.trim())) return 'Unavailable'
    const number = Number(value)
    return Number.isFinite(number) && number >= 0 ? `${number.toFixed(2)} px` : 'Unavailable'
}

export default {
    props: {
        dialog: {
            type: Boolean,
            default: false
        },
        x: {
            type: Number,
            default: 0
        },
        y: {
            type: Number,
            default: 0
        },
        precision: {
            type: [Number, String],
            default: null
        },
        accuracy: {
            type: [Number, String],
            default: null
        },
        pointNumber: {
            type: Number,
            default: 0
        },
        predictionX: {
            type: Array,
            default: () => []
        },
        predictionY: {
            type: Array,
            default: () => []
        }
    },
    computed: {
        pattern() {
            return this.$store.state.calibration.pattern
        },
        mockPattern() {
            return this.$store.state.calibration.mockPattern
        },
        threshold() {
            return this.$store.state.calibration.threshold
        },
        hasPredictionData() {
            return this.predictionX.length > 0 && this.predictionY.length > 0
        },
        totalSamples() {
            return this.predictionX.length
        },
        accuracyDisplay() {
            return formatMetric(this.accuracy)
        },
        precisionDisplay() {
            return formatMetric(this.precision)
        },
        samplesWithinThreshold() {
            if (!this.hasPredictionData) return 0
            return this.predictionX.filter((x, i) => {
                const dist = this.euclidianDistance(this.x, x, this.y, this.predictionY[i])
                return dist <= this.threshold
            }).length
        },
        thresholdPercentage() {
            if (!this.hasPredictionData) return '0.0'
            return ((this.samplesWithinThreshold / this.totalSamples) * 100).toFixed(1)
        },
        centroidDistance() {
            if (!this.hasPredictionData) return 'Unavailable'
            let sumX = 0
            let sumY = 0
            let count = 0
            
            this.predictionX.forEach((x, i) => {
                const dist = this.euclidianDistance(this.x, x, this.y, this.predictionY[i])
                if (dist <= this.threshold) {
                    sumX += x
                    sumY += this.predictionY[i]
                    count++
                }
            })
            
            if (count === 0) return 'Unavailable'
            const centroidX = sumX / count
            const centroidY = sumY / count
            return formatMetric(this.euclidianDistance(this.x, centroidX, this.y, centroidY))
        },
        minDistance() {
            if (!this.hasPredictionData) return '0.00'
            const distances = this.predictionX.map((x, i) => 
                this.euclidianDistance(this.x, x, this.y, this.predictionY[i])
            )
            return Math.min(...distances).toFixed(2)
        },
        maxDistance() {
            if (!this.hasPredictionData) return '0.00'
            const distances = this.predictionX.map((x, i) => 
                this.euclidianDistance(this.x, x, this.y, this.predictionY[i])
            )
            return Math.max(...distances).toFixed(2)
        }
    },
    data() {
        return {
            auxDialog: false,
            selected: false
        }
    },
    watch: {
        dialog(newDialog) {
            this.auxDialog = newDialog
            if (newDialog && this.hasPredictionData) {
                this.$nextTick(() => {
                    this.drawScatterPlot()
                })
            }
        },
        auxDialog(newAuxDialog) {
            this.$emit('close', newAuxDialog);
        },
        mockPattern(newMockPattern) {
            const point = this.pattern[this.pointNumber]
            this.selected = newMockPattern.some(
                (p) => p.x === point.x && p.y === point.y
            )
        },
        pointNumber(newPointNumber) {
            const point = this.pattern[newPointNumber]
            this.selected = this.mockPattern.some(
                (p) => p.x === point.x && p.y === point.y
            )
        }
    },
    methods: {
        select() {
            this.$emit('select', this.pointNumber)
        },
        euclidianDistance(x0, x1, y0, y1) {
            const dx = x1 - x0
            const dy = y1 - y0
            return Math.sqrt(dx * dx + dy * dy)
        },
        drawScatterPlot() {
            if (!this.$refs.scatterCanvas || !this.hasPredictionData) return
            
            const canvas = this.$refs.scatterCanvas
            const ctx = canvas.getContext('2d')
            const width = canvas.width
            const height = canvas.height
            const padding = 30
            
            // Clear canvas
            ctx.fillStyle = '#f5f5f5'
            ctx.fillRect(0, 0, width, height)
            
            const threshold = Number(this.threshold)
            const allX = [...this.predictionX, this.x - threshold, this.x + threshold]
            const allY = [...this.predictionY, this.y - threshold, this.y + threshold]
            const minX = Math.min(...allX)
            const maxX = Math.max(...allX)
            const minY = Math.min(...allY)
            const maxY = Math.max(...allY)
            
            const rangeX = Math.max(maxX - minX, 1)
            const rangeY = Math.max(maxY - minY, 1)
            const scale = Math.min((width - 2 * padding) / rangeX, (height - 2 * padding) / rangeY) / 1.2
            const centerX = (minX + maxX) / 2
            const centerY = (minY + maxY) / 2
            const scaleX = (x) => width / 2 + (x - centerX) * scale
            const scaleY = (y) => height / 2 + (y - centerY) * scale
            
            // Draw grid
            ctx.strokeStyle = '#e0e0e0'
            ctx.lineWidth = 1
            for (let i = 0; i <= 4; i++) {
                const gridX = padding + (i / 4) * (width - 2 * padding)
                const gridY = padding + (i / 4) * (height - 2 * padding)
                ctx.beginPath()
                ctx.moveTo(gridX, padding)
                ctx.lineTo(gridX, height - padding)
                ctx.stroke()
                ctx.beginPath()
                ctx.moveTo(padding, gridY)
                ctx.lineTo(width - padding, gridY)
                ctx.stroke()
            }
            
            // Draw threshold circle around target
            const targetX = scaleX(this.x)
            const targetY = scaleY(this.y)
            const thresholdRadius = threshold * scale
            
            ctx.strokeStyle = 'rgba(128, 128, 128, 0.3)'
            ctx.lineWidth = 2
            ctx.setLineDash([5, 5])
            ctx.beginPath()
            ctx.arc(targetX, targetY, thresholdRadius, 0, Math.PI * 2)
            ctx.stroke()
            ctx.setLineDash([])
            
            // Draw prediction points
            this.predictionX.forEach((x, i) => {
                const y = this.predictionY[i]
                const dist = this.euclidianDistance(this.x, x, this.y, y)
                const px = scaleX(x)
                const py = scaleY(y)
                
                ctx.fillStyle = dist <= this.threshold ? 'rgba(255, 152, 0, 0.6)' : 'rgba(33, 150, 243, 0.6)'
                ctx.beginPath()
                ctx.arc(px, py, 3, 0, Math.PI * 2)
                ctx.fill()
            })
            
            // Draw centroid
            let sumX = 0
            let sumY = 0
            let count = 0
            this.predictionX.forEach((x, i) => {
                const dist = this.euclidianDistance(this.x, x, this.y, this.predictionY[i])
                if (dist <= this.threshold) {
                    sumX += x
                    sumY += this.predictionY[i]
                    count++
                }
            })
            
            if (count > 0) {
                const centroidX = scaleX(sumX / count)
                const centroidY = scaleY(sumY / count)
                ctx.fillStyle = 'rgba(76, 175, 80, 0.5)'
                ctx.strokeStyle = 'rgba(76, 175, 80, 1)'
                ctx.lineWidth = 2
                ctx.beginPath()
                ctx.arc(centroidX, centroidY, 6, 0, Math.PI * 2)
                ctx.fill()
                ctx.stroke()
            }
            
            // Draw target point (calibration point) as crosshair
            ctx.strokeStyle = 'black'
            ctx.lineWidth = 2
            const crossSize = 12
            ctx.beginPath()
            ctx.moveTo(targetX - crossSize, targetY)
            ctx.lineTo(targetX + crossSize, targetY)
            ctx.moveTo(targetX, targetY - crossSize)
            ctx.lineTo(targetX, targetY + crossSize)
            ctx.stroke()
        }
    }
}
</script>

<style scoped>
.modal-content {
    max-height: 70vh;
    overflow-y: auto;
}

.point-metrics,
.sample-statistics-list {
    display: grid;
    gap: 10px;
}

.point-metric,
.sample-statistic {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    column-gap: 12px;
}

.point-metric {
    row-gap: 2px;
}

.point-metric dt {
    font-weight: 700;
}

.sample-statistic dt {
    font-weight: 500;
}

.point-metric dd,
.sample-statistic dd {
    margin: 0;
    text-align: right;
}

.point-metric .metric-description {
    grid-column: 1 / -1;
    text-align: left;
}

.sample-statistic {
    row-gap: 4px;
}

.sample-progress {
    grid-column: 1 / -1;
}

.scatter-container {
    display: flex;
    justify-content: center;
    background-color: #f5f5f5;
    border-radius: 8px;
    padding: 8px;
}

.legend {
    padding: 0;
    list-style: none;
    text-align: left;
    font-size: 12px;
    color: #666;
}

.legend-item {
    display: flex;
    align-items: baseline;
    gap: 6px;
}

.legend-item .v-icon,
.legend-threshold {
    flex: 0 0 12px;
}

.legend-threshold {
    height: 12px;
    border: 1px dashed #888;
    border-radius: 50%;
}

/* Compact row spacing */
.v-card-text .v-row {
    margin-bottom: 0;
}

</style>
