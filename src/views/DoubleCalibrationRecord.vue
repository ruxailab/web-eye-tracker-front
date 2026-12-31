<template>
  <div style="height: 100%;">
    <!-- Fullscreen required during calibration -->
    <v-dialog v-model="fullscreenRequiredDialog" max-width="520" persistent>
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon left>mdi-fullscreen</v-icon>
          Go fullscreen
        </v-card-title>
        <v-card-text>
          Please keep fullscreen on during calibration so the app can measure screen borders correctly.
          <v-alert v-if="fullscreenError" type="error" dense class="mt-3">{{ fullscreenError }}</v-alert>
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn color="#FF425A" dark @click="requestFullscreenAndClose">
            Enter fullscreen
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Block navigation during active calibration -->
    <v-dialog v-model="navigationBlockedDialog" max-width="520">
      <v-card>
        <v-card-title class="d-flex align-center">
          <v-icon left>mdi-lock</v-icon>
          Calibration in progress
        </v-card-title>
        <v-card-text>
          Navigation is disabled during calibration to ensure accurate border
          positioning. Please finish calibration first.
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn color="#FF425A" dark @click="navigationBlockedDialog = false">
            OK
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <div v-if="!model" class="center-container">
      <v-progress-circular :size="80" :width="8" indeterminate color="black" class="loading-spinner"
        style="margin-bottom: 16px;"></v-progress-circular>
      <div>Loading model...</div>
    </div>

    <div v-if="loadingConfig" class="center-container">
      <v-progress-circular :size="80" :width="8" indeterminate color="black" class="loading-spinner"
        style="margin-bottom: 16px;"></v-progress-circular>
      <div>Loading Ruxailab calibration config...</div>
    </div>

    <!-- <div v-if="redirectingToRuxailab" class="center-container">
      <v-progress-circular :size="80" :width="8" indeterminate color="black" class="loading-spinner"
        style="margin-bottom: 16px;"></v-progress-circular>
      <div>Sending calibration data to Ruxailab...</div>
      <div style="margin-top: 16px; font-size: 14px; color: #666;">
        This window will close automatically or you can close it manually.
      </div>
    </div> -->
    <!-- loading case ^ -->

    <!-- Calibration Stepper -->
    <v-dialog v-model="showStepper" persistent max-width="800" :fullscreen="$vuetify.breakpoint.xs">
      <v-card>
        <v-stepper v-model="stepperStep" elevation="0" class="calibration-stepper">
          <v-stepper-header>
            <v-stepper-step :complete="stepperStep > 1" step="1" color="#FF425A">
              Overview
            </v-stepper-step>
            <v-divider></v-divider>
            <v-stepper-step :complete="stepperStep > 2" step="2" color="#FF425A">
              Training
            </v-stepper-step>
            <v-divider></v-divider>
            <v-stepper-step :complete="stepperStep > 3" step="3" color="#FF425A">
              Validation
            </v-stepper-step>
            <v-divider></v-divider>
            <v-stepper-step :complete="stepperStep > 4" step="4" color="#FF425A">
              Complete
            </v-stepper-step>
          </v-stepper-header>

          <v-stepper-items>
            <!-- Step 1: Overview -->
            <v-stepper-content step="1">
              <v-card flat>
                <v-card-text class="text-center px-6 py-6">
                  <v-icon size="50" color="#FF425A" class="mb-4">mdi-eye-settings</v-icon>
                  <h2 class="text-h4 font-weight-bold mb-4">Eye Tracking Calibration</h2>

                  <v-alert color="#002D51" dark class="mb-4 text-left">
                    <div class="text-body-1">
                      <p class="font-weight-bold mb-2">This calibration consists of two phases:</p>
                      <ol class="pl-4">
                        <li class="mb-1"><strong>Training Phase:</strong> The system learns your eye movement patterns
                        </li>
                        <li><strong>Validation Phase:</strong> The system verifies the calibration accuracy</li>
                      </ol>
                    </div>
                  </v-alert>

                  <v-row class="mb-4">
                    <v-col cols="6">
                      <v-alert color="#002D51" dark dense>
                        <div class="d-flex align-center">
                          <v-icon left>mdi-check-circle</v-icon>
                          <span><strong>Success:</strong> You can use the tool</span>
                        </div>
                      </v-alert>
                    </v-col>
                    <v-col cols="6">
                      <v-alert color="#FF425A" dark dense>
                        <div class="d-flex align-center">
                          <v-icon left>mdi-alert-circle</v-icon>
                          <span><strong>Failure:</strong> Repeat calibration</span>
                        </div>
                      </v-alert>
                    </v-col>
                  </v-row>
                </v-card-text>
                <v-card-actions class="justify-center pb-6">
                  <v-btn x-large color="#002D51" dark @click="stepperStep = 2" class="px-8">
                    <v-icon left>mdi-arrow-right</v-icon>
                    Continue
                  </v-btn>
                </v-card-actions>
              </v-card>
            </v-stepper-content>

            <!-- Step 2: Training Instructions -->
            <v-stepper-content step="2">
              <v-card flat>
                <v-card-text class="text-center px-6 py-6">
                  <v-icon size="50" color="#FF425A" class="mb-4">mdi-school</v-icon>
                  <h2 class="text-h4 font-weight-bold mb-4">Training Phase</h2>

                  <v-card outlined class="pa-4 mb-4 text-left">
                    <h3 class="text-h6 font-weight-bold mb-3 text-center">Instructions</h3>
                    <div class="text-body-1">
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-eye</v-icon> <strong>Look at the red
                          dot</strong> that appears on screen</p>
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-keyboard</v-icon> <strong>Press S</strong> when
                        ready to record each point</p>
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-head</v-icon> <strong>Keep your head
                          still</strong> during the entire process</p>
                      <p class="mb-0"><v-icon small color="#FF425A">mdi-target</v-icon> <strong>Follow the
                          points</strong> with your eyes only</p>
                    </div>
                  </v-card>

                  <v-alert color="#FF425A" dark dense class="text-center">
                    <strong>Total points to calibrate:</strong> {{ usedPattern.length }}
                  </v-alert>
                </v-card-text>
                <v-card-actions class="justify-space-between px-6 pb-6">
                  <v-btn text @click="stepperStep = 1">
                    <v-icon left>mdi-arrow-left</v-icon>
                    Back
                  </v-btn>
                  <v-btn x-large color="#002D51" dark :disabled="!recordingReady" @click="startTraining" class="px-8">
                    <v-icon left size="28">mdi-play-circle</v-icon>
                    <span class="text-h6">Start Training</span>
                  </v-btn>
                </v-card-actions>
              </v-card>
            </v-stepper-content>

            <!-- Step 3: Validation Instructions -->
            <v-stepper-content step="3">
              <v-card flat>
                <v-card-text class="text-center px-6 py-6">
                  <v-icon size="50" color="#FF425A" class="mb-4">mdi-check-decagram</v-icon>
                  <h2 class="text-h4 font-weight-bold mb-4">Validation Phase</h2>

                  <v-alert color="#FF425A" dark class="mb-4">
                    <div class="text-center">
                      <p class="font-weight-bold mb-1">Training Complete!</p>
                      <p class="mb-0">Successfully collected {{ circleIrisPoints.length }} training samples</p>
                    </div>
                  </v-alert>

                  <v-card outlined class="pa-4 mb-4 text-left">
                    <h3 class="text-h6 font-weight-bold mb-3 text-center">Validation Instructions</h3>
                    <div class="text-body-1">
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-eye</v-icon> <strong>Look at the red
                          dot</strong> that appears on screen</p>
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-keyboard</v-icon> <strong>Press S</strong> when
                        ready to record each point</p>
                      <p class="mb-2"><v-icon small color="#FF425A">mdi-head</v-icon> <strong>Keep your head
                          still</strong> during the entire process</p>
                      <p class="mb-0"><v-icon small color="#FF425A">mdi-target</v-icon> <strong>Follow the
                          points</strong> with your eyes only</p>
                    </div>
                  </v-card>

                  <v-alert color="#002D51" dark dense class="text-center">
                    <strong>This phase verifies the calibration accuracy</strong>
                  </v-alert>
                </v-card-text>
                <v-card-actions class="justify-center pb-6">
                  <v-btn x-large color="#002D51" dark @click="startValidation" class="px-8">
                    <v-icon left size="28">mdi-play-circle</v-icon>
                    <span class="text-h6">Start Validation</span>
                  </v-btn>
                </v-card-actions>
              </v-card>
            </v-stepper-content>

            <!-- Step 4: Completion -->
            <v-stepper-content step="4">
              <v-card flat>
                <v-card-text class="text-center px-6 py-8">
                  <v-icon size="50" color="#FF425A" class="mb-4">mdi-check-circle</v-icon>
                  <h2 class="text-h3 font-weight-bold mb-4">Calibration Complete!</h2>

                  <v-alert color="#FF425A" dark class="mb-3">
                    <div class="text-center">
                      <p class="font-weight-bold mb-1">Training: {{ circleIrisPoints.length }} samples collected</p>
                      <p class="mb-0">Validation: {{ calibPredictionPoints.length }} samples collected</p>
                    </div>
                  </v-alert>

                  <v-alert color="#002D51" dark class="mb-4">
                    <div class="text-center">
                      <v-icon left>mdi-check-circle</v-icon>
                      <span class="font-weight-bold">Your eye tracking calibration was successful!</span>
                    </div>
                  </v-alert>
                  <v-progress-linear
                    v-if="finishingCalibration"
                    indeterminate
                    color="black"
                    height="4"
                    class="mb-4"
                  />
                  <p v-if="finishingCalibration" class="subtitle-2 grey--text text-center mb-4">
                    Preparing your calibration results, please wait...
                  </p>
                </v-card-text>
                <v-card-actions class="justify-center pb-8">
                  <v-btn x-large color="#002D51" dark :disabled="finishingCalibration || isCollecting"
                    :loading="finishingCalibration" @click="endCalib()" class="px-12">
                    <v-icon left size="32">mdi-check-bold</v-icon>
                    <span class="text-h5">Finish</span>
                  </v-btn>
                </v-card-actions>
              </v-card>
            </v-stepper-content>
          </v-stepper-items>
        </v-stepper>
      </v-card>
    </v-dialog>
    <div v-if="showPressReminder && !showStepper" class="press-reminder-overlay">
      <v-card class="press-reminder-card" elevation="8">
        <v-icon color="#FF425A" class="mr-2">mdi-keyboard</v-icon>
        <span>Press S</span>
      </v-card>
    </div>
    <canvas id="canvas" style="z-index: 0;" />
    <video autoplay id="video-tag" style="display: none;"></video>
  </div>
</template>

<script>
import axios from 'axios';
import { envConfig } from '../config/environment';
import { isFullscreen, requestFullscreen } from '@/services/fullscreen';

const faceLandmarksDetection = require("@tensorflow-models/face-landmarks-detection");
require("@tensorflow/tfjs-backend-webgl");


export default {

  data() {
    return {
      // camera
      webcamfile: null,
      recordWebCam: null,
      configWebCam: {
        audio: false,
        video: {
          width: 640,
          height: 480,
        }
      },

      // calibration
      circleIrisPoints: [],
      liveTraceTrail: [],
      focusProgress: 0,
      onlineRidgeX: null,
      onlineRidgeY: null,
      onlineRidgeReady: false,
      onlineSmoothX: null,
      onlineSmoothY: null,
      calibPredictionPoints: [],
      calibFinished: false,
      currentStep: 1,
      animationRefreshRate: 10,
      animationFrames: 50,
      innerCircleRadius: 5,
      usedPattern: [],
      fromRuxailab: false,
      isCollecting: false,
      faceDetected: true,
      redirectingToRuxailab: false,
      stepperStep: 1,
      showStepper: true,
      calibrationStarted: false,
      loadingConfig: false,

      fullscreenRequiredDialog: false,
      fullscreenError: '',
      recordingReady: false,
      navigationBlockedDialog: false,
      finishingCalibration: false,
      showPressReminder: false,
      pressPromptTimeout: null,
    };
  },
  computed: {
    radius() {
      return this.$store.state.calibration.radius
    },
    offset() {
      return this.$store.state.calibration.offset
    },
    predByPointCount() {
      return this.$store.state.calibration.samplePerPoint
    },
    mockPattern() {
      return this.$store.state.calibration.mockPattern
    },
    backgroundColor() {
      return this.$store.state.calibration.backgroundColor
    },
    pointColor() {
      return this.$store.state.calibration.pointColor
    },
    leftEyeTreshold() {
      return this.$store.state.calibration.leftEyeTreshold
    },
    rightEyeTreshold() {
      return this.$store.state.calibration.rightEyeTreshold
    },
    index() {
      return this.$store.state.calibration.index
    },
    msPerCapture() {
      return this.$store.state.calibration.msPerCapture
    },
    model: {
      get() {
        return this.$store.state.detect.model
      },
      set() { }
    },
    isControlled() {
      return this.$store.state.calibration.isControlled
    },
  },
  async created() {
    console.log("rodou created");

    // Load TensorFlow.js model if not already loaded
    if (!this.$store.state.detect.model) {
      console.log("Loading TensorFlow.js face detection model...");
      try {
        const model = await faceLandmarksDetection.createDetector(
          faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
          {
            runtime: "mediapipe",
            solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh",
            refineLandmarks: true,
            maxFaces: 1,
          }
        );
        this.$store.commit("setModel", model);
        this.$store.commit("setLoaded", model != null);
        console.log("TensorFlow.js model loaded successfully", model);

        // Wait for Vue to update the computed property
        await this.$nextTick();
      } catch (error) {
        console.error("Failed to load TensorFlow.js model:", error);
        alert("Failed to load face detection model. Please refresh the page.");
        return;
      }
    } else {
      console.log("TensorFlow.js model already loaded from store");
    }

    await this.verifyFromRuxailab()
    this.$store.commit('setIndex', 0)
    this.usedPattern = this.generatePoints()

    if (!this.usedPattern.length) {
      return;
    }
    
    await this.startWebCamCapture();
    console.log("chamou drawPoint no created com os valores:", this.usedPattern[0].x, this.usedPattern[0].y);
    this.drawPoint(this.usedPattern[0].x, this.usedPattern[0].y, 1)
    this.advance(this.usedPattern, this.circleIrisPoints, this.msPerCapture)
    this.recordingReady = true
    console.log("UsedPattern inteiro", this.usedPattern);

  },
  mounted() {
    document.addEventListener("fullscreenchange", this.onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", this.onFullscreenChange);
    window.addEventListener("beforeunload", this.onBeforeUnload);

    this.applyCalibrationScrollLock();

    if (!this.isFullscreen()) {
      this.fullscreenRequiredDialog = true;
    }
  },
  beforeDestroy() {
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    document.removeEventListener("webkitfullscreenchange", this.onFullscreenChange);
    window.removeEventListener("beforeunload", this.onBeforeUnload);

    clearTimeout(this.pressPromptTimeout);
    this.removeCalibrationScrollLock();
  },
  beforeRouteLeave(to, from, next) {
    if (this.calibrationStarted && !this.calibFinished && !this.finishingCalibration) {
      this.navigationBlockedDialog = true;
      next(false);
      return;
    }
    next();
  },
  methods: {
    applyCalibrationScrollLock() {
      const body = document.body;
      const html = document.documentElement;
      if (!body || !html) return;

      body.style.overflow = "hidden";
      html.style.overflow = "hidden";
      body.style.overscrollBehavior = "none";
      html.style.overscrollBehavior = "none";
    },
    removeCalibrationScrollLock() {
      const body = document.body;
      const html = document.documentElement;
      if (!body || !html) return;

      body.style.overflow = "";
      html.style.overflow = "";
      body.style.overscrollBehavior = "";
      html.style.overscrollBehavior = "";
    },
    isFullscreen,
    requestFullscreen,
    async requestFullscreenAndClose() {
      this.fullscreenError = '';
      try {
        await this.requestFullscreen(document.documentElement);
      } catch (e) {
        console.error('Could not enter fullscreen:', e);
        this.fullscreenError = 'Could not enter fullscreen. Please allow fullscreen and try again.';
      }
      if (this.isFullscreen()) {
        this.fullscreenRequiredDialog = false;
        this.refreshInitialPoints();
      } else if (!this.fullscreenError) {
        this.fullscreenError = 'Could not enter fullscreen. Please allow fullscreen and try again.';
      }
    },
    onFullscreenChange() {
      if (this.isFullscreen()) {
        this.refreshInitialPoints();
      } else if (this.calibrationStarted && !this.calibFinished) {
        clearTimeout(this.pressPromptTimeout);
        this.showPressReminder = false;
        this.fullscreenRequiredDialog = true;
        this.showStepper = true;
      }
    },
    refreshInitialPoints() {
      if (this.calibrationStarted || this.currentStep !== 1 || !this.usedPattern.length) return;
      const points = this.generatePoints();
      this.usedPattern.splice(0, this.usedPattern.length, ...points);
      if (points.length) this.drawPoint(points[0].x, points[0].y, 1);
    },
    schedulePressPrompt() {
      clearTimeout(this.pressPromptTimeout);
      this.showPressReminder = false;
      this.pressPromptTimeout = setTimeout(() => {
        if (this.calibrationStarted && !this.calibFinished && !this.isCollecting && !this.showStepper) {
          this.showPressReminder = true;
        }
      }, 5000);
    },
    onBeforeUnload(e) {
      if (this.calibrationStarted && !this.calibFinished) {
        e.preventDefault();
        e.returnValue = "";
      }
    },
    startTraining() {
      if (!this.recordingReady) return;
      if (!this.isFullscreen()) {
        this.fullscreenRequiredDialog = true;
        return;
      }
      if (!this.calibrationStarted) this.refreshInitialPoints();
      this.showStepper = false;
      this.calibrationStarted = true;
      this.schedulePressPrompt();
    },
    startValidation() {
      if (!this.isFullscreen()) {
        this.fullscreenRequiredDialog = true;
        return;
      }
      this.showStepper = false;
      this.calibrationStarted = true;
      this.schedulePressPrompt();
    },
    advance(pattern, whereToSave, timeBetweenCaptures) {
      const th = this
      var i = 0
      async function keydownHandler(event) {
        // Block key press if stepper is shown
        if (th.showStepper) {
          return;
        }

        if ((event.key === "s" || event.key === "S" || event.key === "Enter")) {
          clearTimeout(th.pressPromptTimeout);
          th.showPressReminder = false;
          if (!th.isFullscreen()) {
            th.fullscreenRequiredDialog = true;
            th.showStepper = true;
            return;
          }
          if (i < pattern.length) {
            document.removeEventListener('keydown', keydownHandler)
            th.isCollecting = true
            try {
              await th.extract(pattern[i], timeBetweenCaptures)
            } catch (e) {
              th.isCollecting = false
              if (e && e.message === "fullscreen_required") {
                th.fullscreenRequiredDialog = true
                th.showStepper = true
                document.addEventListener('keydown', keydownHandler)
                return
              }
              throw e
            }
            th.isCollecting = false

            th.$store.commit('setIndex', i)
            i++

            if (i < pattern.length) {
              await th.triggerAnimation(pattern[i - 1], pattern[i], th.animationRefreshRate)
              th.schedulePressPrompt();
              document.addEventListener('keydown', keydownHandler)
            } else {
              // Completed all points - finalize
              th.$store.commit('setIndex', i)
              th.savePoint(whereToSave, th.usedPattern)
              const canvas = document.getElementById('canvas');
              const ctx = canvas.getContext('2d');
              ctx.clearRect(0, 0, canvas.width, canvas.height)
              // Show stepper at step 3 (validation) or step 4 (completion)
              if (th.currentStep === 1) {
                th.nextStep();
              } else {
                th.stepperStep = 4;
                th.showStepper = true;
              }
            }
          }
        }
      }
      document.addEventListener('keydown', keydownHandler)
    },
    nextStep() {
      clearTimeout(this.pressPromptTimeout);
      this.showPressReminder = false;
      this.usedPattern.forEach(element => {
        delete element.data;
      });
      this.$store.commit('setIndex', 0)
      this.currentStep = 2
      this.stepperStep = 3;
      this.showStepper = true;
      this.calibrationStarted = false;

      console.log("nextStep rodou drawPoint com os valores:", this.usedPattern[0].x, this.usedPattern[0].y);

      this.drawPoint(this.usedPattern[0].x, this.usedPattern[0].y, 1)
      this.advance(this.usedPattern, this.calibPredictionPoints, this.msPerCapture)
    },
    async extract(point, timeBetweenCaptures) {
      point.data = [];
      for (var a = 0; a < this.predByPointCount;) {
        if (!this.isFullscreen()) {
          throw new Error("fullscreen_required");
        }
        const prediction = await this.detectFace();

        // 🛡️ DEFENSIVE GUARD: Check if face is detected
        // When user moves face out of frame, prediction array is empty
        // This prevents crash: "Cannot read property 'annotations' of undefined"
        if (!prediction || prediction.length === 0) {
          this.faceDetected = false;
          console.warn('Face not detected. Waiting for face to return...');
          await new Promise(resolve => setTimeout(resolve, 500));
          continue; // Skip this iteration and retry
        }

        this.faceDetected = true;
        const pred = prediction[0];

        // Additional safety check for required annotations
        if (!pred.keypoints || !pred.keypoints[468] || !pred.keypoints[473]) {
          console.warn('Incomplete face landmarks detected. Retrying...');
          await new Promise(resolve => setTimeout(resolve, 500));
          continue;
        }

        const keypoints = pred.keypoints;
        const leftIris = [keypoints[468].x, keypoints[468].y];
        const rightIris = [keypoints[473].x, keypoints[473].y];
        const leftEyelidTip = keypoints[386];
        const leftEyelidBottom = keypoints[374];
        const isLeftBlink = this.calculateDistance(leftEyelidTip, leftEyelidBottom) < this.leftEyeTreshold;
        const rightEyelidTip = keypoints[159];
        const rightEyelidBottom = keypoints[145];
        const isRightBlink = this.calculateDistance(rightEyelidTip, rightEyelidBottom) < this.rightEyeTreshold;

        if (isLeftBlink || isRightBlink) {
          console.log('eyes closed, disconsidered');
          // set timer so that when eyes open it doesnt select the unstable values
          await new Promise(resolve => setTimeout(resolve, 500));
        } else {
          const lIn = keypoints[362];
          const lOut = keypoints[263];
          const rOut = keypoints[33];
          const rIn = keypoints[133];
          const nose = keypoints[1];
          let normFeatures = null;
          if (lIn && lOut && rOut && rIn && nose) {
            const lWidth = Math.hypot(lOut.x - lIn.x, lOut.y - lIn.y) || 1;
            const rWidth = Math.hypot(rIn.x - rOut.x, rIn.y - rOut.y) || 1;
            const lCx = (lIn.x + lOut.x) / 2;
            const lCy = (lIn.y + lOut.y) / 2;
            const rCx = (rOut.x + rIn.x) / 2;
            const rCy = (rOut.y + rIn.y) / 2;
            const eyeMidX = (rOut.x + lOut.x) / 2;
            const eyeMidY = (rOut.y + lOut.y) / 2;
            const interOcular = Math.hypot(lOut.x - rOut.x, lOut.y - rOut.y) || 1;
            normFeatures = {
              norm_lx: (leftIris[0] - lCx) / lWidth,
              norm_ly: (leftIris[1] - lCy) / lWidth,
              norm_rx: (rightIris[0] - rCx) / rWidth,
              norm_ry: (rightIris[1] - rCy) / rWidth,
              head_yaw: (nose.x - eyeMidX) / interOcular,
              head_pitch: (nose.y - eyeMidY) / interOcular,
              head_roll: Math.atan2(lOut.y - rOut.y, lOut.x - rOut.x),
            };
          }
          const newPrediction = { leftIris, rightIris, normFeatures };
          point.data.push(newPrediction);
          this.focusProgress = Math.min(1, a / Math.max(1, this.predByPointCount));
          if (normFeatures) {
            let pred = null;
            if (this.onlineRidgeReady) {
              pred = this.predictOnlineRidge(normFeatures);
            } else {
              const avgNx = (normFeatures.norm_lx + normFeatures.norm_rx) / 2;
              const avgNy = (normFeatures.norm_ly + normFeatures.norm_ry) / 2;
              pred = {
                x: Math.max(0, Math.min(window.innerWidth, window.innerWidth * (0.5 + avgNx * 3.0))),
                y: Math.max(0, Math.min(window.innerHeight, window.innerHeight * (0.5 - avgNy * 4.2))),
              };
            }
            if (pred) {
              if (this.onlineSmoothX === null) {
                this.onlineSmoothX = pred.x;
                this.onlineSmoothY = pred.y;
              } else {
                const alpha = 0.22;
                this.onlineSmoothX = alpha * pred.x + (1 - alpha) * this.onlineSmoothX;
                this.onlineSmoothY = alpha * pred.y + (1 - alpha) * this.onlineSmoothY;
              }
              this.liveTraceTrail.push({ x: this.onlineSmoothX, y: this.onlineSmoothY });
              if (this.liveTraceTrail.length > 26) this.liveTraceTrail.shift();
            }
          }
          const radius = (this.radius / this.predByPointCount) * a
          this.drawPoint(point.x, point.y, radius)
          a++;
          if (a >= this.predByPointCount) {
            this.fitOnlineRidge();
          }
        }
        await new Promise(resolve => setTimeout(resolve, timeBetweenCaptures));
      }
    },
    async triggerAnimation(origin, target, animationRefreshRate) {
      const frames = this.animationFrames
      const deltaX = (target.x - origin.x) / frames;
      const deltaY = (target.y - origin.y) / frames;

      for (let d = 1; d <= frames; d++) {
        const xPosition = origin.x + deltaX * d;
        const yPosition = origin.y + deltaY * d;
        if (d == frames) {
          this.drawPoint(xPosition, yPosition, 1);
        } else {
          const radius = (this.radius / frames) * (frames - d)
          this.drawPoint(xPosition, yPosition, radius);
        }
        await new Promise(resolve => setTimeout(resolve, animationRefreshRate));
      }
    },
    calculateDistance(eyelidTip, eyelidBottom) {
      const xDistance = eyelidBottom[0] - eyelidTip[0];
      const yDistance = eyelidBottom[1] - eyelidTip[1];
      const distance = Math.sqrt(xDistance * xDistance + yDistance * yDistance);
      return distance;
    },
    solveLinearSystem(A, b) {
      const n = b.length;
      const M = A.map((row, i) => [...row, b[i]]);
      for (let col = 0; col < n; col++) {
        let maxRow = col;
        for (let r = col + 1; r < n; r++) {
          if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
        }
        [M[col], M[maxRow]] = [M[maxRow], M[col]];
        const pivot = M[col][col];
        if (Math.abs(pivot) < 1e-9) return null;
        for (let j = col; j <= n; j++) M[col][j] /= pivot;
        for (let r = 0; r < n; r++) {
          if (r === col) continue;
          const factor = M[r][col];
          for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
        }
      }
      return M.map((row) => row[n]);
    },
    fitRidgeWeights(X, y, lambda = 1.0) {
      const d = X[0].length;
      const XtX = Array.from({ length: d }, () => Array(d).fill(0));
      const Xty = Array(d).fill(0);
      for (let i = 0; i < X.length; i++) {
        const row = X[i];
        const target = y[i];
        for (let j = 0; j < d; j++) {
          Xty[j] += row[j] * target;
          for (let k = j; k < d; k++) {
            XtX[j][k] += row[j] * row[k];
          }
        }
      }
      for (let j = 0; j < d; j++) {
        for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
        if (j > 0) XtX[j][j] += lambda;
      }
      return this.solveLinearSystem(XtX, Xty);
    },
    fitOnlineRidge() {
      const pts = this.usedPattern.filter((p) => p.data && p.data.length > 0);
      if (pts.length < 2) return;
      const Xx = [];
      const Xy = [];
      const yx = [];
      const yy = [];
      pts.forEach((p) => {
        p.data.forEach((d) => {
          if (!d.normFeatures) return;
          const nf = d.normFeatures;
          Xx.push([1, nf.norm_lx, nf.norm_rx, nf.norm_lx - nf.norm_rx, nf.head_yaw, nf.head_pitch, nf.head_roll]);
          Xy.push([1, nf.norm_ly, nf.norm_ry, nf.norm_ly - nf.norm_ry, nf.head_yaw, nf.head_pitch, nf.head_roll]);
          yx.push(p.x);
          yy.push(p.y);
        });
      });
      if (Xx.length < 20) return;
      const wx = this.fitRidgeWeights(Xx, yx, 0.001);
      const wy = this.fitRidgeWeights(Xy, yy, 0.001);
      if (wx && wy) {
        this.onlineRidgeX = wx;
        this.onlineRidgeY = wy;
        this.onlineRidgeReady = true;
      }
    },
    predictOnlineRidge(nf) {
      if (!this.onlineRidgeX || !this.onlineRidgeY) return null;
      const fx = [1, nf.norm_lx, nf.norm_rx, nf.norm_lx - nf.norm_rx, nf.head_yaw, nf.head_pitch, nf.head_roll];
      const fy = [1, nf.norm_ly, nf.norm_ry, nf.norm_ly - nf.norm_ry, nf.head_yaw, nf.head_pitch, nf.head_roll];
      let px = 0;
      let py = 0;
      for (let i = 0; i < 7; i++) {
        px += fx[i] * this.onlineRidgeX[i];
        py += fy[i] * this.onlineRidgeY[i];
      }
      return {
        x: Math.max(0, Math.min(window.innerWidth, px)),
        y: Math.max(0, Math.min(window.innerHeight, py)),
      };
    },
    drawPoint(x, y, radius) {
      const canvas = document.getElementById('canvas');

      console.log('Window size:', window.innerWidth, 'x', window.innerHeight);

      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = this.backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Thermal heatmap trail during calibration
      if (this.liveTraceTrail.length > 1) {
        for (let i = 0; i < this.liveTraceTrail.length; i++) {
          const pt = this.liveTraceTrail[i];
          const t = (i + 1) / this.liveTraceTrail.length;
          const r = 22 + t * 38;
          const hue = Math.round(210 - t * 210);
          const grad = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, r);
          grad.addColorStop(0, `hsla(${hue}, 95%, 55%, ${0.08 + t * 0.2})`);
          grad.addColorStop(0.55, `hsla(${hue}, 90%, 50%, ${0.04 + t * 0.1})`);
          grad.addColorStop(1, `hsla(${hue}, 90%, 50%, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      //circle 
      ctx.beginPath();
      ctx.strokeStyle = this.pointColor;
      ctx.fillStyle = this.pointColor;
      ctx.arc(
        x,
        y,
        radius,
        0,
        Math.PI * 2,
        false
      );
      ctx.stroke();
      ctx.fill();
      // inner circle
      ctx.beginPath();
      ctx.strokeStyle = "red";
      ctx.fillStyle = "red";
      ctx.arc(
        x,
        y,
        this.innerCircleRadius,
        0,
        Math.PI * 2,
        false
      );
      ctx.stroke();
      ctx.fill();
      // hollow circumference
      ctx.strokeStyle = this.pointColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, this.radius, 0, 2 * Math.PI, false);
      ctx.stroke();
    },
    async endCalib() {
      if (this.finishingCalibration) return;
      this.finishingCalibration = true;
      this.calibrationStarted = false;

      this.calibPredictionPoints.forEach(element => {
        delete element.point_x;
        delete element.point_y;
      })
      const screenHeight = window.innerHeight
      const screenWidth = window.innerWidth

      let predictions = await this.$store.dispatch('sendData', {
        fromRuxailab: false,
        circleIrisPoints: this.circleIrisPoints,
        calibPredictionPoints: this.calibPredictionPoints,
        screenHeight,
        screenWidth,
        k: this.$store.state.calibration.pointNumber,
        threshold: this.$store.state.calibration.threshold,
        userId: this.$store.state.userId,
        studyId: this.$store.state.studyId,
      })

      if (typeof predictions === 'string') {
        predictions = predictions.replace(/NaN/g, '1');
        try {
          predictions = JSON.parse(predictions);
        } catch (error) {
          console.error('Error parsing predictions string:', error);
        }
      }
      this.$store.commit('setCalibValidationResult', predictions)

      for (var a = 0; a < this.usedPattern.length; a++) {
        const element = predictions[this.usedPattern[a].x.toString().split('.')[0]]?.[this.usedPattern[a].y.toString().split('.')[0]];

        if (element) {
          this.usedPattern[a].precision = element.PrecisionSD == null ? null : Number(element.PrecisionSD).toFixed(2);
          this.usedPattern[a].accuracy = element.Accuracy == null ? null : Number(element.Accuracy).toFixed(2);
          this.usedPattern[a].predictionX = element.predicted_x || [];
          this.usedPattern[a].predictionY = element.predicted_y || [];
        } else {
          this.usedPattern[a].precision = null;
          this.usedPattern[a].accuracy = null;
          this.usedPattern[a].predictionX = [];
          this.usedPattern[a].predictionY = [];
        }
      }

      // Update the store's pattern with the prediction data
      this.$store.commit('setPattern', this.usedPattern)

      this.$store.dispatch('extractXYValues', { extract: this.circleIrisPoints, hasCalib: true })
      this.$store.dispatch('extractXYValues', { extract: this.calibPredictionPoints, hasCalib: false })

      this.$store.commit('setRuntimeData', {
        usedPattern: this.usedPattern,
        circleIrisPoints: this.circleIrisPoints,
        calibPredictionPoints: this.calibPredictionPoints,
        sourceScreen: { width: screenWidth, height: screenHeight },
        fromRuxailab: this.fromRuxailab,
      })
      if (!this.fromRuxailab) {
        this.$store.commit('setFromDashboard', false)
        this.$store.commit('setMockPattern', [])
      }

      await this.stopRecord()
      this.calibFinished = true

      this.$router.push(
        `/postCalibration?redirectingToRuxailab=${this.fromRuxailab}`
      )
    },
    savePoint(whereToSave, patternLike) {
      patternLike.forEach(point => {
        point.data.forEach(element => {
          const data = {
            left_iris_x: element.leftIris[0],
            left_iris_y: element.leftIris[1],
            right_iris_x: element.rightIris[0],
            right_iris_y: element.rightIris[1],
            point_x: point.x,
            point_y: point.y,
          }
          if (element.normFeatures) {
            Object.assign(data, element.normFeatures);
          }
          whereToSave.push(data)
        });
      });
    },
    // canvas related
    async startWebCamCapture() {
      // Request permission for screen capture

      return navigator.mediaDevices
        .getUserMedia(this.configWebCam)
        .then(async (mediaStreamObj) => {
          // Create media recorder object
          this.recordWebCam = new MediaRecorder(mediaStreamObj, {
            mimeType: "video/webm;",
          });

          let recordingWebCam = [];
          let video = document.getElementById("video-tag");
          video.srcObject = mediaStreamObj;
          // Define screen capture events
          // Save frames to recordingWebCam array
          this.recordWebCam.ondataavailable = (ev) => {
            recordingWebCam.push(ev.data);
          };
          // OnStop WebCam Record
          const th = this;

          this.recordWebCam.onstop = () => {
            // Generate blob from the frames
            let blob = new Blob(recordingWebCam, { type: "video/webm" });
            recordingWebCam = [];
            const uploadMediaWebCam = { blob: blob, name: mediaStreamObj.id };
            th.webcamfile = uploadMediaWebCam;
            // End webcam capture
            mediaStreamObj.getTracks().forEach((track) => track.stop());
            th.stopRecord();
          };

          // Init record webcam
          this.recordWebCam.start();

          // Wait for video to be fully ready with proper dimensions
          video.onloadedmetadata = async () => {
            // Additional wait to ensure video renders properly
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        })
        .catch((e) => {
          console.error("Error", e);
        });
    },

    async verifyFromRuxailab() {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.has('auth') && urlParams.has('test')) {
        this.fromRuxailab = true
        await this.getRuxailabConfig(urlParams.get('auth'), urlParams.get('test'));
      }
    },

    async getRuxailabConfig(userId, testId) {
      this.loadingConfig = true;
      const { data } = await axios.get(
        `${envConfig.ruxailabUrl}/getCalibrationConfig`,
        { params: { testId } }
      );


      const calibrationConfig = data.calibrationConfig;

      this.$store.commit('setCalibrationConfig', calibrationConfig);
      this.loadingConfig = false;
    },

    async detectFace(retryCount = 0) {
      const maxRetries = 50; // Maximum 5 seconds of retries (50 * 100ms)

      const video = document.getElementById("video-tag");

      // Ensure video has valid dimensions before processing
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
        if (retryCount < maxRetries) {
          console.warn('Video not ready yet, waiting...');
          await new Promise(resolve => setTimeout(resolve, 100));
          return this.detectFace(retryCount + 1); // Retry with incremented count
        } else {
          console.error('Video failed to load after maximum retries');
          throw new Error('Video not ready');
        }
      }

      // Ensure model is loaded before attempting face detection
      if (!this.model) {
        if (retryCount < maxRetries) {
          console.warn('TensorFlow model not loaded yet, waiting...', retryCount);
          await new Promise(resolve => setTimeout(resolve, 100));
          return this.detectFace(retryCount + 1); // Retry with incremented count
        } else {
          console.error('TensorFlow model failed to load after maximum retries');
          throw new Error('TensorFlow model not loaded');
        }
      }

      const lastPrediction = await this.model.estimateFaces(video, {
        flipHorizontal: false,
      });

      // Send to backend for real-time validation
      // if (lastPrediction && lastPrediction.length) {
      //   try {
      //     await axios.post("/api/realtime-validation", { prediction: lastPrediction });
      //   } catch (err) {
      //     // Ignore error silently to not interrupt calibration
      //   }
      // }

      return lastPrediction
    },

    async stopRecord() {
      if (!this.recordWebCam) return;
      if (this.recordWebCam.state != "inactive") {
        await this.stopWebCamCapture();
      }
    },

    async stopWebCamCapture() {
      await this.recordWebCam.stop();
      this.calibFinished = true;
    },
    generatePoints() {
      const width = window.innerWidth
      const height = window.innerHeight
      const offset = this.offset || 100
      const pointNum = Number(this.$store.state.calibration.pointNumber || 9)

      const possiblePatterns = [
        [
          { x: offset, y: height - offset },
          { x: width - offset, y: offset },
        ],
        [
          { x: offset, y: height - offset },
          { x: width / 2, y: height / 2 },
          { x: width - offset, y: offset },
        ],
        [
          { x: offset, y: offset },
          { x: width - offset, y: offset },
          { x: offset, y: height - offset },
          { x: width - offset, y: height - offset },
        ],
        [
          { x: offset, y: offset },
          { x: width - offset, y: offset },
          { x: width / 2, y: height / 2 },
          { x: offset, y: height - offset },
          { x: width - offset, y: height - offset },
        ],
        [
          { x: offset, y: offset },
          { x: offset, y: height / 2 },
          { x: offset, y: height - offset },
          { x: width - offset, y: offset },
          { x: width - offset, y: height / 2 },
          { x: width - offset, y: height - offset },
        ],
        [
          { x: offset, y: offset },
          { x: offset, y: height / 2 },
          { x: offset, y: height - offset },
          { x: width / 2, y: height / 2 },
          { x: width - offset, y: offset },
          { x: width - offset, y: height / 2 },
          { x: width - offset, y: height - offset },
        ],
        [
          { x: offset, y: offset },
          { x: offset, y: height / 2 },
          { x: offset, y: height - offset },
          { x: width / 2, y: offset },
          { x: width / 2, y: height - offset },
          { x: width - offset, y: offset },
          { x: width - offset, y: height / 2 },
          { x: width - offset, y: height - offset },
        ],
        [
          { x: offset, y: offset },
          { x: offset, y: height / 2 },
          { x: offset, y: height - offset },
          { x: width / 2, y: offset },
          { x: width / 2, y: height / 2 },
          { x: width / 2, y: height - offset },
          { x: width - offset, y: offset },
          { x: width - offset, y: height / 2 },
          { x: width - offset, y: height - offset },
        ]
      ]

      return possiblePatterns.find(
        pattern => pattern.length === pointNum
      ) || []
    }
  },
};
</script>

<style scoped>
#canvas {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}

.press-reminder-overlay {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.press-reminder-card {
  display: flex;
  align-items: center;
  padding: 12px 20px;
  border-radius: 8px;
  font-size: 18px;
  font-weight: 600;
}

.center-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100vh;
  font-size: 18px;
  color: #333;
}

/* Calibration Header */
.calibration-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  background: rgba(255, 255, 255, 0.95);
  padding: 16px 24px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  z-index: 100;
  backdrop-filter: blur(10px);
}

.progress-container {
  max-width: 600px;
  margin: 0 auto;
}

.progress-text {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.step-label {
  font-size: 16px;
  font-weight: 600;
  color: #2c3e50;
}

.point-counter {
  font-size: 14px;
  font-weight: 500;
  color: #4caf50;
  background: #e8f5e9;
  padding: 4px 12px;
  border-radius: 12px;
}

/* Face not detected warning */
.face-warning {
  position: fixed;
  top: 100px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(255, 152, 0, 0.95);
  color: white;
  padding: 12px 24px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  font-weight: 600;
  font-size: 15px;
  z-index: 100;
  box-shadow: 0 4px 16px rgba(255, 152, 0, 0.5);
  animation: shake 0.5s ease-in-out infinite;
}

@keyframes shake {

  0%,
  100% {
    transform: translateX(-50%) translateY(0);
  }

  25% {
    transform: translateX(-50%) translateY(-2px);
  }

  75% {
    transform: translateX(-50%) translateY(2px);
  }
}

/* Collecting indicator */
.collecting-indicator {
  position: fixed;
  top: 100px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(76, 175, 80, 0.95);
  color: white;
  padding: 12px 24px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  font-weight: 600;
  font-size: 15px;
  z-index: 99;
  box-shadow: 0 4px 16px rgba(76, 175, 80, 0.4);
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {

  0%,
  100% {
    box-shadow: 0 4px 16px rgba(76, 175, 80, 0.4);
  }

  50% {
    box-shadow: 0 4px 24px rgba(76, 175, 80, 0.6);
  }
}

/* Instruction boxes */
.instruction-box {
  position: absolute;
  top: 35%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(255, 255, 255, 0.97);
  padding: 32px 48px;
  border-radius: 16px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15);
  text-align: center;
  z-index: 10;
  max-width: 500px;
  backdrop-filter: blur(10px);
}

.instruction-title {
  font-size: 28px;
  font-weight: 600;
  color: #2c3e50;
  margin-bottom: 12px;
}

.instruction-text {
  font-size: 18px;
  color: #555;
  margin-bottom: 8px;
}

.instruction-subtext {
  font-size: 14px;
  color: #888;
  font-style: italic;
}

.instruction-box-small {
  position: absolute;
  top: 20%;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(255, 255, 255, 0.95);
  padding: 12px 24px;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.1);
  text-align: center;
  z-index: 10;
  backdrop-filter: blur(10px);
}

.instruction-text-small {
  font-size: 16px;
  color: #555;
  margin: 0;
  font-weight: 500;
}

/* Completion box */
.completion-box {
  position: absolute;
  top: 45%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(255, 255, 255, 0.98);
  padding: 48px 64px;
  border-radius: 20px;
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.2);
  text-align: center;
  z-index: 10;
  max-width: 600px;
  backdrop-filter: blur(10px);
}

.completion-title {
  font-size: 32px;
  font-weight: 700;
  color: #2c3e50;
  margin-bottom: 12px;
}

.completion-text {
  font-size: 18px;
  color: #555;
  margin-bottom: 8px;
}

.completion-subtext {
  font-size: 14px;
  color: #888;
  margin-bottom: 16px;
}

/* Keyboard key styling */
kbd {
  background: #f4f4f4;
  border: 1px solid #ccc;
  border-radius: 4px;
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.2);
  padding: 4px 8px;
  font-family: monospace;
  font-weight: 600;
  font-size: 16px;
  color: #333;
}

/* Calibration Stepper */
.calibration-stepper .v-stepper__header {
  box-shadow: none !important;
  background-color: #002D51 !important;
  border-radius: 0px !important;
  padding: 0px !important;
}

.calibration-stepper {
  box-shadow: none !important;
  border-radius: 0px !important;
  overflow: hidden !important;
}

.calibration-stepper .v-stepper__step__step {
  background-color: rgba(255, 255, 255, 0.3) !important;
  color: white !important;
}

.calibration-stepper .v-stepper__step--active .v-stepper__step__step {
  background-color: #FF425A !important;
  color: white !important;
}

.calibration-stepper .v-stepper__step--complete .v-stepper__step__step {
  background-color: #FF425A !important;
  color: white !important;
}

.calibration-stepper .v-stepper__step .v-stepper__label {
  color: white !important;
  font-size: 16px !important;
  font-weight: 600 !important;
  text-shadow: none !important;
}

.calibration-stepper .v-stepper__step--active .v-stepper__label {
  color: white !important;
}

.calibration-stepper .v-stepper__step--complete .v-stepper__label {
  color: white !important;
}

.calibration-stepper .v-divider {
  border-color: rgba(255, 255, 255, 0.3) !important;
}
</style>

<style>
/* Fix dialog centering - without scoped */
.v-dialog__content {
  width: 100% !important;
  align-items: center !important;
  justify-content: center !important;
}
</style>
