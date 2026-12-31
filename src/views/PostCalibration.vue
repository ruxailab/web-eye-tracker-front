<template>
    <div class="scroll-container">
        <v-alert v-if="restoreError" type="error" prominent>
            {{ restoreError }}
            <v-btn v-if="!redirectingToRuxailab" text to="/dashboard">My Calibrations</v-btn>
        </v-alert>
        <template v-else>
        <div class="post-header">
            <div v-if="modelComparison" class="active-model-badge">
                <v-chip small color="indigo" dark class="mr-2 font-weight-medium">
                    <v-icon left x-small>mdi-eye</v-icon>
                    Canvas: {{ activeCanvasModel }}
                </v-chip>
                <v-chip v-if="compareModel" small color="deep-orange" dark class="font-weight-medium">
                    Overlay: {{ compareModel }}
                </v-chip>
            </div>
            <v-spacer />
            <v-btn v-if="redirectingToRuxailab" @click="sendCalibToRuxailab" color="success"
                :loading="savingCalib" :disabled="savingCalib || sentToRuxailab">Send calibration and return to
                RUXAILAB</v-btn>
            <v-btn v-if="!redirectingToRuxailab" icon aria-label="Calibration settings" title="Calibration settings"
                :disabled="savingCalib" @click="callConfigModal">
                <v-icon>mdi-cog</v-icon>
            </v-btn>
            <v-btn v-if="!redirectingToRuxailab" class="back-to-calibrations" color="primary" outlined
                :disabled="savingCalib" to="/dashboard">
                <v-icon left>mdi-arrow-left</v-icon>
                My Calibrations
            </v-btn>
            <v-btn v-if="!redirectingToRuxailab && !fromDashboard && canvasReady"
                class="save-calibration-button" color="primary" :loading="savingCalib" :disabled="savingCalib"
                @click="saveCalib">{{ sourceCalibration ? 'Update calibration' : 'Save calibration' }}</v-btn>
        </div>

        <div v-if="saveError || sessionWarning || (fromDashboard && !modelComparison)" class="post-alerts">
            <v-alert v-if="saveError" type="error" dense>{{ saveError }}</v-alert>
            <v-alert v-if="sessionWarning" type="warning" dense>{{ sessionWarning }}</v-alert>
            <v-alert v-if="fromDashboard && !modelComparison" type="warning" dense>
                Model comparison is unavailable: the saved data may be incomplete or recalculation did not return a comparison.
            </v-alert>
        </div>

        <div class="calibration-board">
            <div v-if="!redirectingToRuxailab" class="board-toolbar">
                <span>Drag to pan · Scroll to zoom</span>
                <v-spacer />
                <v-btn icon small aria-label="Zoom out" title="Zoom out" @click="zoomAtCenter(1 / 1.25)">
                    <v-icon>mdi-minus</v-icon>
                </v-btn>
                <span class="board-zoom">{{ Math.round(boardView.zoom * 100) }}%</span>
                <v-btn icon small aria-label="Zoom in" title="Zoom in" @click="zoomAtCenter(1.25)">
                    <v-icon>mdi-plus</v-icon>
                </v-btn>
                <v-btn text small @click="fitBoard">Fit all</v-btn>
                <v-btn
                    v-if="hasLivePredictors"
                    small
                    depressed
                    color="indigo"
                    dark
                    class="ml-2 text-none"
                    @click="showLiveTracing = true"
                >
                    <v-icon left small>mdi-eye-outline</v-icon>
                    Live Gaze Tracing
                </v-btn>
            </div>
            <div v-if="!referenceFrame" class="board-notice">
                Original screen dimensions are unavailable; only recorded points are shown.
            </div>
            <canvas ref="calibrationCanvas" class="calibration-canvas"
                :class="{ 'calibration-canvas-readonly': redirectingToRuxailab }"
                :aria-label="redirectingToRuxailab ? 'Calibration board' :
                    'Calibration board: drag to pan, scroll to zoom, and click a calibration point for details'"
                v-on="redirectingToRuxailab ? {} : {
                    pointerdown: startPan, pointermove: movePan, pointerup: endPan,
                    pointercancel: cancelPan, lostpointercapture: cancelPan, wheel: zoomWithWheel
                }" />
        </div>

        <div v-if="!redirectingToRuxailab">
            <PointModal :x="Number(x)" :y="Number(y)" :precision="precision" :accuracy="accuracy"
                :dialog="dialog" :pointNumber="pointNumber" :predictionX="predictionX" :predictionY="predictionY"
                @close="dialogCancel" @select="select" />
        </div>
        <ConfigModal v-if="!redirectingToRuxailab" :configDialog="configDialog" :saving="savingCalib"
            :recalibrating="recalibrating" :recalibration-error="recalibrationError" :save-error="saveError"
            :updating="!!sourceCalibration"
            :integrated="redirectingToRuxailab" @close="configDialogCancel"
            @recalib="recalibrate" @save="saveCalib" />
        <ModelComparisonPanel
            v-if="modelComparison && !redirectingToRuxailab"
            :comparison="modelComparison"
            :active-canvas-model="activeCanvasModel"
            :compare-model="compareModel"
            @change-canvas-model="handleChangeCanvasModel"
            @change-compare-model="handleChangeCompareModel"
            @change-split="handleChangeSplit"
            @reset-to-selected="handleResetToSelected"
        />
        <LiveGazeOverlay
            v-if="showLiveTracing && hasLivePredictors"
            :live-predictors="modelComparison.live_predictors"
            :initial-model="activeCanvasModel"
            :dataset-info="modelComparison.dataset"
            @close="showLiveTracing = false"
        />

        </template>
    </div>
</template>

<script>
import PointModal from '@/components/calibration/PointModal.vue'
import ConfigModal from '@/components/calibration/ConfigModal.vue'
import ModelComparisonPanel from '@/components/calibration/ModelComparisonPanel.vue'
import LiveGazeOverlay from '@/components/calibration/LiveGazeOverlay.vue'
import firebase from 'firebase/app'
import 'firebase/auth'
import { isFullscreen, requestFullscreen } from '@/services/fullscreen'
import {
    createPostCalibrationSessionId, readPostCalibrationSession, savePostCalibrationSession,
} from '@/services/postCalibrationSession'
import {
    calibrationBounds, fitCalibrationBounds, zoomCalibrationView, calibrationWorldPoint,
} from '@/services/calibrationBoard'

export default {
    components: {
        PointModal,
        ConfigModal,
        ModelComparisonPanel,
        LiveGazeOverlay
    },

    data() {
        return {
            x: 0,
            y: 0,
            precision: null,
            accuracy: null,
            dialog: false,
            configDialog: false,
            pointNumber: 0,
            predictionX: [],
            predictionY: [],
            redirectingToRuxailab: this.$route.query.redirectingToRuxailab === 'true',
            savingCalib: false,
            recalibrating: false,
            recalibrationError: '',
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
            showLiveTracing: false,
            originalPattern: [],
            boardView: { zoom: 1, x: 0, y: 0 },
            boardFitZoom: 1,
            boardSize: { width: 0, height: 0 },
            panGesture: null,
        }
    },

    async mounted() {
        window.addEventListener('resize', this.handleBoardResize)
        await this.initializeSession()
    },

    beforeDestroy() {
        window.removeEventListener('resize', this.handleBoardResize)
        if (this._boardResizeObserver) this._boardResizeObserver.disconnect()
    },

    computed: {
        referenceFrame() {
            const source = this.$store.state.calibration.runtime.sourceScreen
            if (source && Number.isFinite(source.width) && source.width > 0 &&
                Number.isFinite(source.height) && source.height > 0) return source
            const dataset = this.modelComparison?.dataset
            if (dataset && Number.isFinite(dataset.screen_width) && dataset.screen_width > 0 &&
                Number.isFinite(dataset.screen_height) && dataset.screen_height > 0) {
                return { width: dataset.screen_width, height: dataset.screen_height }
            }
            return null
        },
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
        sourceCalibration() {
            return this.$store.state.calibration.sourceCalibration
        },
        calibValidationResult() {
            return this.$store.state.predict.calibValidationResult
        },
        modelComparison() {
            return this.calibValidationResult?.model_comparison || null
        },
        hasLivePredictors() {
            const lp = this.modelComparison?.live_predictors
            return Boolean(lp && Object.keys(lp).length > 0)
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
                    : 'Could not restore this calibration. Return to My Calibrations or start a new one.'
                return
            }
        } else if (this.pattern.length && !this.sessionId) {
            try {
                this.sessionId = createPostCalibrationSessionId()
                if (await this.persistSession()) {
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
                : 'Could not restore this calibration. Return to My Calibrations or start a new one.'
            return
        }
        await this.$nextTick()
        if (this.pattern.some(point => Number.isFinite(point.rawX) && Number.isFinite(point.rawY))) {
            this.$store.commit('setCalibrationPattern', this.pattern.map(point =>
                Number.isFinite(point.rawX) && Number.isFinite(point.rawY)
                    ? { ...point, x: point.rawX, y: point.rawY } : point
            ))
        }
        this.originalPattern = this.pattern.map(point => ({ ...point }))
        if (this.modelComparison && this.modelComparison.selected_model) {
            this.activeCanvasModel = this.modelComparison.selected_model
        } else {
            this.activeCanvasModel = this.$store.state.calibration.models || 'Linear Regression'
        }
        this.applyCalibResult()
        this.canvasReady = true
        this.fitBoard()
      },
        async persistSession() {
            try {
                const state = this.$store.state.calibration
                const calibration = { ...state }
                delete calibration.calibrations
                delete calibration.integrationToken
                const user = firebase.auth().currentUser
                if (!this.redirectingToRuxailab && (!user || user.isAnonymous)) {
                    throw new Error('Authenticated user is required')
                }
                await savePostCalibrationSession(this.sessionId, {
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

        async restoreSession() {
            const snapshot = await readPostCalibrationSession(this.sessionId)
            const user = firebase.auth().currentUser
            if (!snapshot || snapshot.integrated !== this.redirectingToRuxailab ||
                (!snapshot.integrated && (!user || user.isAnonymous || snapshot.uid !== user.uid))) {
                throw new Error('No matching calibration session')
            }
            const calibration = snapshot.calibration
            if (!snapshot.integrated && !Object.prototype.hasOwnProperty.call(calibration, 'sourceCalibration')) {
                calibration.sourceCalibration = { id: null }
            }
            this.$store.commit('setCalibrationConfig', calibration)
            this.$store.commit('setCalibName', calibration.calibName)
            this.$store.commit('setStudyId', calibration.studyId)
            this.$store.commit('setUserId', calibration.userId)
            this.$store.commit('setRuntimeData', calibration.runtime)
            this.$store.commit('setCalibValidationResult', snapshot.result ?? null)
            this.sentToRuxailab = snapshot.sentToRuxailab === true
        },

        extractPointsFromMap(sourceMap) {
            if (!sourceMap) return []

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
                    predictionX: bestData.predicted_x || [],
                    predictionY: bestData.predicted_y || [],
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

        async recalibrate() {
            if (this.recalibrating || this.savingCalib) return
            this.recalibrationError = ''
            if (this.fromDashboard || this.sourceCalibration) {
                const source = this.sourceCalibration
                if (!source?.id) {
                    this.recalibrationError = 'Reopen this calibration from My Calibrations before recalibrating.'
                    return
                }
                const user = firebase.auth().currentUser
                if (source.source !== 'standalone' || source.studyId != null ||
                    !user || user.isAnonymous || source.userId !== user.uid) {
                    this.recalibrationError = 'Only your own standalone calibrations can be recalibrated here. Study calibrations cannot be updated.'
                    return
                }
            }
            const pointNumber = Number(this.$store.state.calibration.pointNumber)
            if (!Number.isInteger(pointNumber) || pointNumber < 2 || pointNumber > 9) {
                this.recalibrationError = 'This calibration does not have a supported point count (2–9). Start a new calibration from My Calibrations.'
                return
            }
            this.recalibrating = true
            try {
                if (!isFullscreen()) await requestFullscreen()
                if (!isFullscreen()) throw new Error('Fullscreen was not entered')
            } catch (error) {
                console.error('Could not enter fullscreen:', error)
                this.recalibrationError = 'Could not enter fullscreen. Please allow fullscreen and try again.'
                this.recalibrating = false
                return
            }
            try {
                await this.$router.push('/calibration/record')
            } catch (error) {
                console.error('Could not start recalibration:', error)
                this.recalibrationError = 'Could not start recalibration. Please try again.'
            } finally {
                this.recalibrating = false
            }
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

        fitBoard() {
            const canvas = this.$refs.calibrationCanvas
            if (!canvas) return
            if (typeof ResizeObserver !== 'undefined' && this._observedCanvas !== canvas) {
                if (this._boardResizeObserver) this._boardResizeObserver.disconnect()
                this._boardResizeObserver = new ResizeObserver(() => this.handleBoardResize())
                this._boardResizeObserver.observe(canvas)
                this._observedCanvas = canvas
            }
            const rect = canvas.getBoundingClientRect()
            const bounds = calibrationBounds(this.pattern, this.comparePatternOverlay, this.referenceFrame)
            const view = fitCalibrationBounds(bounds, rect.width, rect.height)
            if (!view) return
            this.boardView = view
            this.boardFitZoom = view.zoom
            this.drawCalibPoints()
        },

        handleBoardResize() {
            if (!this.canvasReady || !this.$refs.calibrationCanvas) return
            const rect = this.$refs.calibrationCanvas.getBoundingClientRect()
            if (!this.boardSize.width || !this.boardSize.height) {
                this.fitBoard()
                return
            }
            this.boardView = {
                ...this.boardView,
                x: this.boardView.x + (rect.width - this.boardSize.width) / 2,
                y: this.boardView.y + (rect.height - this.boardSize.height) / 2,
            }
            this.drawCalibPoints()
        },

        zoomBoard(x, y, factor) {
            const zoom = Math.min(this.boardFitZoom * 20,
                Math.max(this.boardFitZoom / 10, this.boardView.zoom * factor))
            this.boardView = zoomCalibrationView(this.boardView, x, y, zoom)
            this.drawCalibPoints()
        },

        zoomAtCenter(factor) {
            const rect = this.$refs.calibrationCanvas.getBoundingClientRect()
            this.zoomBoard(rect.width / 2, rect.height / 2, factor)
        },

        zoomWithWheel(event) {
            event.preventDefault()
            const rect = event.currentTarget.getBoundingClientRect()
            this.zoomBoard(event.clientX - rect.left, event.clientY - rect.top,
                Math.exp(-event.deltaY * 0.0015))
        },

        startPan(event) {
            if (event.button !== 0 || this.panGesture) return
            this.panGesture = {
                pointerId: event.pointerId, x: event.clientX, y: event.clientY,
                viewX: this.boardView.x, viewY: this.boardView.y, moved: false,
            }
            event.currentTarget.setPointerCapture(event.pointerId)
        },

        movePan(event) {
            const gesture = this.panGesture
            if (!gesture || gesture.pointerId !== event.pointerId) return
            const dx = event.clientX - gesture.x
            const dy = event.clientY - gesture.y
            if (!gesture.moved && Math.hypot(dx, dy) < 4) return
            gesture.moved = true
            this.boardView = { ...this.boardView, x: gesture.viewX + dx, y: gesture.viewY + dy }
            this.drawCalibPoints()
        },

        endPan(event) {
            const gesture = this.panGesture
            if (!gesture || gesture.pointerId !== event.pointerId) return
            this.panGesture = null
            if (!gesture.moved) this.handleCanvasClick(event)
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId)
            }
        },

        cancelPan(event) {
            if (this.panGesture?.pointerId === event.pointerId) this.panGesture = null
        },

        handleCanvasClick(event) {
            const canvas = event.currentTarget
            const rect = canvas.getBoundingClientRect()
            const click = calibrationWorldPoint(this.boardView, event.clientX - rect.left, event.clientY - rect.top)

            let closestIndex = -1
            let minDist = Infinity
            const hitRadius = 30 / this.boardView.zoom

            for (let i = 0; i < this.pattern.length; i++) {
                const p = this.pattern[i]
                const dist = this.euclidianDistance(p.x, click.x, p.y, click.y)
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
            if (this.savingCalib || this.fromDashboard || this.redirectingToRuxailab) return
            this.saveError = ''
            if (this.sourceCalibration && !this.sourceCalibration.id) {
                this.saveError = 'This older session cannot be saved safely. Reopen the original calibration from My Calibrations or start a new calibration.'
                return
            }
            this.savingCalib = true
            try {
                await this.$store.dispatch('saveCalib')
            } catch (error) {
                console.error('Could not save calibration:', error)
                this.saveError = 'Could not save calibration. Please try again.'
                this.savingCalib = false
                return
            }
            this.$store.commit('setFromDashboard', true)
            this.persistSession()
            try {
                await this.$router.push('/dashboard')
            } catch (error) {
                console.error('Could not open My Calibrations:', error)
                this.saveError = 'Calibration saved, but My Calibrations could not be opened.'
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
            const canvas = this.$refs.calibrationCanvas
            const rect = canvas.getBoundingClientRect()
            const ratio = window.devicePixelRatio || 1
            canvas.width = Math.round(rect.width * ratio)
            canvas.height = Math.round(rect.height * ratio)
            this.boardSize = { width: rect.width, height: rect.height }
            const ctx = canvas.getContext('2d')
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
            ctx.fillStyle = '#eceff1'
            ctx.fillRect(0, 0, rect.width, rect.height)
            const view = this.boardView
            ctx.setTransform(ratio * view.zoom, 0, 0, ratio * view.zoom, ratio * view.x, ratio * view.y)
            if (this.referenceFrame) {
                ctx.fillStyle = this.backgroundColor
                ctx.fillRect(0, 0, this.referenceFrame.width, this.referenceFrame.height)
                ctx.strokeStyle = '#78909c'
                ctx.lineWidth = 1 / view.zoom
                ctx.strokeRect(0, 0, this.referenceFrame.width, this.referenceFrame.height)
                ctx.lineWidth = 1
                ctx.save()
                ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
                ctx.fillStyle = '#37474f'
                ctx.font = '600 13px sans-serif'
                const label = `Screen (${this.referenceFrame.width} × ${this.referenceFrame.height} px)`
                const labelX = Math.min(view.x, Math.max(0, rect.width - ctx.measureText(label).width))
                ctx.fillText(label, labelX, view.y - 6)
                ctx.restore()
            }
        },

        drawCentroid(x, y, r, color) {
            const ctx = this.$refs.calibrationCanvas.getContext('2d')
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
        },

        drawPoints(x, y, r, color) {
            const ctx = this.$refs.calibrationCanvas.getContext('2d')
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, y, r, 0, Math.PI * 2)
            ctx.fill()
        },

        drawCalibMarks(x, y, s, color) {
            const ctx = this.$refs.calibrationCanvas.getContext('2d')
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
            const ctx = this.$refs.calibrationCanvas.getContext('2d')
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
    height: 100vh;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    position: relative;
    padding: 16px;
}

.post-header,
.board-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}

.post-header {
    min-height: 36px;
    margin-bottom: 12px;
}

.post-header,
.post-alerts,
.board-toolbar,
.board-notice {
    flex-shrink: 0;
}

.calibration-board {
    display: flex;
    flex-direction: column;
    flex: 1 0 auto;
    overflow: hidden;
    border: 1px solid #cfd8dc;
    border-radius: 6px;
}

.board-toolbar {
    padding: 8px 12px;
    background: #fff;
}

.board-zoom {
    min-width: 48px;
    text-align: center;
}

.board-notice {
    padding: 4px 12px 8px;
    background: #fff;
}

.calibration-canvas {
    display: block;
    width: 100%;
    height: 0;
    min-height: 320px;
    flex: 1 0 320px;
    cursor: grab;
    touch-action: none;
}

.calibration-canvas:active {
    cursor: grabbing;
}

.calibration-canvas-readonly,
.calibration-canvas-readonly:active {
    cursor: default;
    touch-action: auto;
}

.post-alerts .v-alert {
    margin-bottom: 12px;
}

.active-model-badge {
    display: flex;
    align-items: center;
}
</style>
