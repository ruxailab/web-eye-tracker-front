<template>
    <div class="scroll-container">
        <v-alert v-if="restoreError" type="error" prominent>
            {{ restoreError }}
            <v-btn v-if="!redirectingToRuxailab" text to="/dashboard">All Calibrations</v-btn>
        </v-alert>
        <template v-else>
        <canvas id="canvas" style="width: 100%; height: 100%;" @click="handleCanvasClick" />

        <v-btn v-if="$route.query.redirectingToRuxailab !== 'true'" class="back-to-calibrations"
            color="primary" to="/dashboard">
            <v-icon left>mdi-arrow-left</v-icon>
            All Calibrations
        </v-btn>

        <div v-if="modelComparison" class="active-model-badge">
            <v-chip small color="indigo" dark class="mr-2 font-weight-medium">
                <v-icon left x-small>mdi-eye</v-icon>
                Canvas: {{ activeCanvasModel }}
            </v-chip>
            <v-chip v-if="compareModel" small color="deep-orange" dark class="font-weight-medium">
                Overlay: {{ compareModel }}
            </v-chip>
        </div>

        <div>
            <PointModal :x="Number(x)" :y="Number(y)" :precision="Number(precision)" :accuracy="Number(accuracy)"
                :dialog="dialog" :pointNumber="pointNumber" :predictionX="predictionX" :predictionY="predictionY"
                @close="dialogCancel" @select="select" />
        </div>
        <ConfigModal :configDialog="configDialog" :saving="savingCalib" @close="configDialogCancel"
            @recalib="recalibrate" @save="saveCalib" />
        <v-col class="pa-0">
            <DraggableFloatingButton @click="callConfigModal" :icon="'mdi-cog'" />
        </v-col>

        <ModelComparisonPanel
            v-if="modelComparison"
            :comparison="modelComparison"
            :active-canvas-model="activeCanvasModel"
            :compare-model="compareModel"
            @change-canvas-model="handleChangeCanvasModel"
            @change-compare-model="handleChangeCompareModel"
            @change-split="handleChangeSplit"
            @reset-to-selected="handleResetToSelected"
        />

        <div class="button-overlay">
            <v-alert v-if="saveError" type="error" dense>{{ saveError }}</v-alert>
            <v-alert v-if="sessionWarning" type="warning" dense>{{ sessionWarning }}</v-alert>
            <v-alert v-if="fromDashboard && !modelComparison" type="warning" dense>
                Model comparison is unavailable: the saved data may be incomplete or recalculation did not return a comparison.
            </v-alert>
            <v-btn @click="recalibrate" color="primary">Recalibrate all points</v-btn>
            <v-btn v-if="redirectingToRuxailab" @click="sendCalibToRuxailab" color="success"
                :loading="savingCalib" :disabled="savingCalib || sentToRuxailab">Send this calib to
                Ruxailab</v-btn>
        </div>
        </template>
    </div>
</template>

<script>
import PointModal from '@/components/calibration/PointModal.vue'
import DraggableFloatingButton from '@/components/general/DraggableFloatingButton.vue'
import ConfigModal from '@/components/calibration/ConfigModal.vue'
import ModelComparisonPanel from '@/components/calibration/ModelComparisonPanel.vue'
import firebase from 'firebase/app'
import 'firebase/auth'
import {
    createPostCalibrationSessionId, readPostCalibrationSession, savePostCalibrationSession,
} from '@/services/postCalibrationSession'

export default {
    components: {
        PointModal,
        DraggableFloatingButton,
        ConfigModal,
        ModelComparisonPanel
    },

    data() {
        return {
            x: 0,
            y: 0,
            precision: 0,
            accuracy: 0,
            dialog: false,
            configDialog: false,
            pointNumber: 0,
            predictionX: [],
            predictionY: [],
            redirectingToRuxailab: false,
            savingCalib: false,
            sentToRuxailab: false,
            saveError: '',
            restoreError: '',
            sessionWarning: '',
            sessionId: null,
            canvasReady: false,
            activeCanvasModel: null,
            compareModel: null,
            activeSplit: 'leave_one_point_out',
            useComparisonCanvas: false,
            comparePatternOverlay: [],
            originalPattern: [],
        }
    },

    async mounted() {
        await this.initializeSession()
    },

    computed: {
        radius() {
            return this.$store.state.calibration.radius
        },
        backgroundColor() {
            return this.$store.state.calibration.backgroundColor
        },
        pattern() {
            return this.$store.state.calibration.runtime.usedPattern
        },
        mockPattern() {
            return this.$store.state.calibration.mockPattern
        },
        threshold() {
            return this.$store.state.calibration.threshold
        },
        fromDashboard() {
            return this.$store.state.calibration.fromDashboard
        },
        calibValidationResult() {
            return this.$store.state.predict.calibValidationResult
        },
        modelComparison() {
            return this.calibValidationResult?.model_comparison || null
        },
        circleIrisPoints() {
            return this.$store.state.calibration.runtime.circleIrisPoints
        },
        calibPredictionPoints() {
            return this.$store.state.calibration.runtime.calibPredictionPoints
        }
    },

    watch: {
        '$route.query.session'(id) {
            if (id !== this.sessionId) this.initializeSession()
        },
        threshold() {
            if (this.canvasReady) {
                this.drawCalibPoints()
                this.persistSession()
            }
        },
        mockPattern() {
            if (this.canvasReady) {
                this.drawCalibPoints()
                this.persistSession()
            }
        }
    },

    methods: {
      async initializeSession() {
        this.canvasReady = false
        await this.verifyFromRuxailab()
        this.restoreError = ''
        if (this.$route.query.session) {
            try {
                this.sessionId = this.$route.query.session
                this.restoreSession()
            } catch (error) {
                console.error('Could not restore calibration:', error)
                this.restoreError = this.redirectingToRuxailab
                    ? 'Could not restore this calibration. Please reopen it from RUXAILAB.'
                    : 'Could not restore this calibration. Return to All Calibrations or start a new one.'
                return
            }
        } else if (this.pattern.length && !this.sessionId) {
            try {
                this.sessionId = createPostCalibrationSessionId()
                if (this.persistSession()) {
                    await this.$router.replace({
                        query: { ...this.$route.query, session: this.sessionId },
                    })
                }
            } catch (error) {
                console.error('Could not prepare calibration refresh recovery:', error)
                this.sessionWarning = 'This calibration could not be stored temporarily and may be lost on refresh.'
            }
        } else {
            this.restoreError = this.redirectingToRuxailab
                ? 'Could not restore this calibration. Please reopen it from RUXAILAB.'
                : 'Could not restore this calibration. Return to All Calibrations or start a new one.'
            return
        }
        await this.$nextTick()
        this.originalPattern = this.pattern.map(point => ({ ...point }))
        if (this.modelComparison && this.modelComparison.selected_model) {
            this.activeCanvasModel = this.modelComparison.selected_model
        } else {
            this.activeCanvasModel = this.$store.state.calibration.models || 'Linear Regression'
        }
        this.applyCalibResult()
        this.initCanvas()
        this.canvasReady = true
        this.drawCalibPoints()
      },
        persistSession() {
            try {
                const state = this.$store.state.calibration
                const calibration = { ...state }
                delete calibration.calibrations
                delete calibration.integrationToken
                const user = firebase.auth().currentUser
                if (!this.redirectingToRuxailab && (!user || user.isAnonymous)) {
                    throw new Error('Authenticated user is required')
                }
                savePostCalibrationSession(this.sessionId, {
                    version: 1,
                    integrated: this.redirectingToRuxailab,
                    uid: this.redirectingToRuxailab ? null : user.uid,
                    integrationToken: this.redirectingToRuxailab ? state.integrationToken : null,
                    sentToRuxailab: this.sentToRuxailab,
                    calibration,
                    result: this.calibValidationResult,
                })
                this.sessionWarning = ''
                return true
            } catch (error) {
                console.error('Could not save temporary calibration session:', error)
                this.sessionWarning = 'This calibration could not be stored temporarily and may be lost on refresh.'
                return false
            }
        },

        restoreSession() {
            const snapshot = readPostCalibrationSession(this.sessionId)
            const user = firebase.auth().currentUser
            if (!snapshot || snapshot.integrated !== this.redirectingToRuxailab ||
                (!snapshot.integrated && (!user || user.isAnonymous || snapshot.uid !== user.uid))) {
                throw new Error('No matching calibration session')
            }
            const calibration = snapshot.calibration
            this.$store.commit('setCalibrationConfig', calibration)
            this.$store.commit('setCalibName', calibration.calibName)
            this.$store.commit('setStudyId', calibration.studyId)
            this.$store.commit('setUserId', calibration.userId)
            this.$store.commit('setRuntimeData', calibration.runtime)
            this.$store.commit('setCalibValidationResult', snapshot.result ?? null)
            this.sentToRuxailab = snapshot.sentToRuxailab === true
        },

        getViewportScale() {
            const source = this.$store.state.calibration.runtime.sourceScreen
            if (source && this.pattern.some(p => p.rawX != null)) {
                return {
                    sx: window.innerWidth / source.width,
                    sy: window.innerHeight / source.height,
                }
            }
            const ds = this.modelComparison?.dataset
            if (ds && ds.screen_width && ds.screen_height && this.pattern.some(p => p.rawX != null)) {
                return {
                    sx: window.innerWidth / ds.screen_width,
                    sy: window.innerHeight / ds.screen_height,
                }
            }
            return { sx: 1, sy: 1 }
        },

        extractPointsFromMap(sourceMap) {
            if (!sourceMap) return []
            const { sx, sy } = this.getViewportScale()

            return this.pattern.map((p, idx) => {
                let bestData = null
                let minDistance = Infinity
                const targetX = p.rawX != null ? p.rawX : p.x
                const targetY = p.rawY != null ? p.rawY : p.y

                if (this.$store.state.calibration.runtime.sourceScreen && p.rawX != null && p.rawY != null) {
                    bestData = sourceMap[String(targetX).split('.')[0]]?.[String(targetY).split('.')[0]] || null
                } else Object.keys(sourceMap).forEach(xStr => {
                    if (!/^-?\d+(\.\d+)?$/.test(xStr)) return
                    const innerObj = sourceMap[xStr]
                    if (!innerObj || typeof innerObj !== 'object' || Array.isArray(innerObj)) return
                    const xVal = parseFloat(xStr)

                    Object.keys(innerObj).forEach(yStr => {
                        if (!/^-?\d+(\.\d+)?$/.test(yStr)) return
                        const yVal = parseFloat(yStr)
                        const dist = Math.hypot(xVal - targetX, yVal - targetY)
                        if (dist < minDistance && dist < 50) {
                            minDistance = dist
                            bestData = innerObj[yStr]
                        }
                    })
                })

                if (!bestData) {
                    console.warn(`⚠️ No nearby data found for point ${idx} (x=${p.x}, y=${p.y})`)
                    return {
                        ...p,
                        predictionX: [],
                        predictionY: [],
                        precision: null,
                        accuracy: null
                    }
                }

                return {
                    ...p,
                    predictionX: (bestData.predicted_x || []).map(v => v * sx),
                    predictionY: (bestData.predicted_y || []).map(v => v * sy),
                    precision: bestData.PrecisionSD,
                    accuracy: bestData.Accuracy
                }
            })
        },

        getModelPointsMap(modelName) {
            if (!this.modelComparison || !this.modelComparison.models) return null
            const entry = this.modelComparison.models.find(m => m.model_name === modelName)
            if (!entry) return null
            const splitObj = entry[this.activeSplit] || entry.stratified_80_20
            return splitObj ? splitObj.points_map : null
        },

        applyCalibResult() {
            if (!this.calibValidationResult) {
                console.warn('❌ calibValidationResult is null/undefined')
                return
            }

            let sourceMap = this.calibValidationResult
            if (this.useComparisonCanvas && this.activeCanvasModel && this.modelComparison) {
                const compMap = this.getModelPointsMap(this.activeCanvasModel)
                if (compMap) sourceMap = compMap
            }

            const hasPointMap = Object.keys(sourceMap).some(key => /^-?\d+(\.\d+)?$/.test(key))
            const adapted = hasPointMap ? this.extractPointsFromMap(sourceMap) : this.originalPattern.map(point => ({ ...point }))
            this.$store.commit('setCalibrationPattern', adapted)

            if (this.compareModel && this.modelComparison) {
                const cmpMap = this.getModelPointsMap(this.compareModel)
                this.comparePatternOverlay = cmpMap ? this.extractPointsFromMap(cmpMap) : []
            } else {
                this.comparePatternOverlay = []
            }
        },

        handleChangeCanvasModel(modelName) {
            this.activeCanvasModel = modelName
            this.useComparisonCanvas = true
            if (this.compareModel === modelName) {
                this.compareModel = null
            }
            this.applyCalibResult()
            this.drawCalibPoints()
        },

        handleChangeCompareModel(modelName) {
            this.compareModel = modelName || null
            if (this.compareModel) {
                this.useComparisonCanvas = true
            }
            this.applyCalibResult()
            this.drawCalibPoints()
        },

        handleChangeSplit(splitName) {
            this.activeSplit = splitName
            if (this.useComparisonCanvas) {
                this.applyCalibResult()
                this.drawCalibPoints()
            }
        },

        handleResetToSelected() {
            this.activeCanvasModel = this.modelComparison?.selected_model || 'Linear Regression'
            this.compareModel = null
            this.useComparisonCanvas = false
            this.applyCalibResult()
            this.drawCalibPoints()
        },

        async verifyFromRuxailab() {
            this.redirectingToRuxailab = this.$route.query.redirectingToRuxailab === 'true'
        },

        callConfigModal() {
            this.configDialog = true
        },

        recalibrate() {
            this.$router.back()
        },

        async sendCalibToRuxailab() {
            this.savingCalib = true
            this.saveError = ''
            try {
                const screenHeight = window.screen.height
                const screenWidth = window.screen.width

                await this.$store.dispatch('sendData', {
                    fromRuxailab: true,
                    circleIrisPoints: this.circleIrisPoints,
                    calibPredictionPoints: this.calibPredictionPoints,
                    screenHeight,
                    screenWidth,
                    k: this.$store.state.calibration.pointNumber,
                    threshold: this.threshold,
                })
                this.sentToRuxailab = true
                this.persistSession()
            } catch (error) {
                console.error('Could not send calibration:', error)
                this.saveError = 'Could not send calibration. Please try again or reopen calibration from RUXAILAB.'
            } finally {
                this.savingCalib = false
            }
        },

        select(pointNumber) {
            this.$store.commit(
                'setMockPatternElement',
                this.pattern[pointNumber]
            )
        },

        handleCanvasClick(event) {
            const canvas = event.currentTarget
            const rect = canvas.getBoundingClientRect()
            const scaleX = canvas.width / rect.width
            const scaleY = canvas.height / rect.height
            const clickX = (event.clientX - rect.left) * scaleX
            const clickY = (event.clientY - rect.top) * scaleY

            let closestIndex = -1
            let minDist = Infinity
            const hitRadius = 30

            for (let i = 0; i < this.pattern.length; i++) {
                const p = this.pattern[i]
                const dist = this.euclidianDistance(p.x, clickX, p.y, clickY)
                if (dist < minDist) {
                    minDist = dist
                    closestIndex = i
                }
            }

            if (closestIndex !== -1 && minDist <= hitRadius) {
                this.callModal(this.pattern[closestIndex], closestIndex)
            }
        },

        drawCalibPoints() {
            const pointSize = 3.5
            this.initCanvas()
            for (var i = 0; i < this.pattern.length; i++) {
                const pt = this.pattern[i]
                const isSelected = this.mockPattern.some(
                    (p) => p.x === pt.x && p.y === pt.y
                )
                const crossColor = isSelected ? 'black' : '#37474f'
                const dashColor = this.compareModel ? '#1565c0' : (isSelected ? 'green' : 'red')
                const pointsColor = this.compareModel ? 'rgba(21, 101, 192, 0.72)' : (isSelected ? 'green' : 'orange')
                const centroidColor = this.compareModel ? 'rgba(21, 101, 192, 0.25)' : (isSelected ? 'rgba(0, 0, 255, 0.3)' : 'rgba(128, 128, 128, 0.3)')
                const deniedPointColor = this.compareModel ? 'rgba(21, 101, 192, 0.35)' : (isSelected ? 'blue' : 'red')

                this.drawCalibMarks(pt.x, pt.y, 24, crossColor)
                var sumX = 0
                var sumY = 0
                var count = 0
                var allSumX = 0
                var allSumY = 0
                const totalLen = pt.predictionX ? pt.predictionX.length : 0

                for (var a = 0; a < totalLen; a++) {
                    const px = pt.predictionX[a]
                    const py = pt.predictionY[a]
                    allSumX += px
                    allSumY += py
                    const distance = this.euclidianDistance(pt.x, px, pt.y, py)
                    if (distance <= this.threshold) {
                        this.drawPoints(px, py, pointSize, pointsColor)
                        sumX += px
                        sumY += py
                        count++
                    } else {
                        this.drawPoints(px, py, pointSize, deniedPointColor)
                    }
                }
                if (totalLen > 0) {
                    const centroidX = count > 0 ? sumX / count : allSumX / totalLen
                    const centroidY = count > 0 ? sumY / count : allSumY / totalLen
                    const radius = Math.min(Math.max(10, (Number(pt.precision) || 0) * 0.4), 55)
                    this.drawDash(centroidX, centroidY, pt.x, pt.y, dashColor)
                    this.drawCentroid(centroidX, centroidY, radius, centroidColor)
                }

                if (this.comparePatternOverlay && this.comparePatternOverlay[i]) {
                    const cmpPt = this.comparePatternOverlay[i]
                    const cmpLen = cmpPt.predictionX ? cmpPt.predictionX.length : 0
                    if (cmpLen > 0) {
                        let cmpSumX = 0
                        let cmpSumY = 0
                        for (let b = 0; b < cmpLen; b++) {
                            const cpx = cmpPt.predictionX[b]
                            const cpy = cmpPt.predictionY[b]
                            cmpSumX += cpx
                            cmpSumY += cpy
                            this.drawPoints(cpx, cpy, 3.0, 'rgba(216, 67, 21, 0.55)')
                        }
                        const cmpCx = cmpSumX / cmpLen
                        const cmpCy = cmpSumY / cmpLen
                        const cmpRadius = Math.min(Math.max(10, (Number(cmpPt.precision) || 0) * 0.4), 55)
                        this.drawDash(cmpCx, cmpCy, pt.x, pt.y, '#d84315')
                        this.drawCentroid(cmpCx, cmpCy, cmpRadius, 'rgba(216, 67, 21, 0.22)')
                    }
                }
            }
        },
        async saveCalib() {
            this.savingCalib = true
            this.saveError = ''
            try {
                await this.$store.dispatch('saveCalib')
                this.$router.push('/dashboard')
            } catch (error) {
                console.error('Could not save calibration:', error)
                this.saveError = 'Could not save calibration. Please try again.'
            } finally {
                this.savingCalib = false
            }
        },
        callModal(patternLike, pointNumber) {
            this.x = patternLike.x
            this.y = patternLike.y
            this.precision = patternLike.precision
            this.accuracy = patternLike.accuracy
            this.predictionX = patternLike.predictionX || []
            this.predictionY = patternLike.predictionY || []
            this.dialog = true
            this.pointNumber = pointNumber
        },

        euclidianDistance(x0, x1, y0, y1) {
            return Math.hypot(x1 - x0, y1 - y0)
        },

        initCanvas() {
            const canvas = document.getElementById('canvas')
            console.log('🖼️ Canvas:', canvas)
            canvas.width = window.innerWidth
            canvas.height = window.innerHeight

            const ctx = canvas.getContext('2d')
            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.fillStyle = this.backgroundColor
            ctx.fillRect(0, 0, canvas.width, canvas.height)
        },

        drawCentroid(x, y, r, color) {
            const ctx = document.getElementById('canvas').getContext('2d')
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
        },

        drawPoints(x, y, r, color) {
            const ctx = document.getElementById('canvas').getContext('2d')
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
        },

        drawCalibMarks(x, y, s, color) {
            const ctx = document.getElementById('canvas').getContext('2d')
            ctx.strokeStyle = color

            ctx.beginPath()
            ctx.moveTo(x - s, y)
            ctx.lineTo(x + s, y)
            ctx.stroke()

            ctx.beginPath()
            ctx.moveTo(x, y - s)
            ctx.lineTo(x, y + s)
            ctx.stroke()
        },

        drawDash(fx, fy, tx, ty, color) {
            const ctx = document.getElementById('canvas').getContext('2d')
            ctx.strokeStyle = color
            ctx.setLineDash([5, 5])
            ctx.beginPath()
            ctx.moveTo(fx, fy)
            ctx.lineTo(tx, ty)
            ctx.stroke()
            ctx.setLineDash([])
        },

        dialogCancel(v) {
            this.dialog = v
        },

        configDialogCancel(v) {
            this.configDialog = v
        },
    }
}
</script>

<style>
.scroll-container {
    width: 100%;
    position: relative;
}

.instructions-overlay {
    position: fixed;
    top: 90px;
    right: 24px;
    z-index: 999;
    max-width: 300px;
}

.button-overlay {
    position: fixed;
    bottom: 20px;
    left: 24px;
    display: flex;
    gap: 12px;
    z-index: 20;
}

.back-to-calibrations {
    position: fixed;
    top: 16px;
    right: 20px;
    z-index: 25;
}

.active-model-badge {
    position: fixed;
    top: 16px;
    left: 20px;
    z-index: 25;
    display: flex;
    align-items: center;
}
</style>
