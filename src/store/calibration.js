import axios from 'axios';
import firebase from 'firebase/app';
import 'firebase/firestore';
import router from '@/router';
export default {
  state: {
    calibName: "",
    pointNumber: 9,
    samplePerPoint: 90,
    radius: 20,
    offset: 100,
    backgroundColor: "#FFFFFFFF",
    pointColor: "#000000FF",
    customColors: false,
    models: "Linear Regression",
    blinkFilter: true,
    leftEyeTreshold: 5,
    rightEyeTreshold: 5,
    index: 0,
    msPerCapture: 100,
    pattern: [],
    mockPattern: [],
    threshold: 200,
    calibrations: [],
    fromDashboard: false,
    runtime: {
      circleIrisPoints: [],
      calibPredictionPoints: [],
      usedPattern: [],
      finished: false,
    },
    studyId: null,
    userId: null,
  },
  mutations: {
    setCalibrationConfig(state, config) {
      state.pointNumber = config.pointNumber ?? state.pointNumber;
      state.samplePerPoint = config.samplePerPoint ?? state.samplePerPoint;
      state.radius = config.radius ?? state.radius;
      state.offset = config.offset ?? state.offset;
      state.backgroundColor = config.backgroundColor ?? state.backgroundColor;
      state.pointColor = config.pointColor ?? state.pointColor;
      state.customColors = config.customColors ?? state.customColors;
      state.models = config.models ?? state.models;
      state.blinkFilter = config.blinkFilter ?? state.blinkFilter;
      state.leftEyeTreshold = config.leftEyeTreshold ?? state.leftEyeTreshold;
      state.rightEyeTreshold =
        config.rightEyeTreshold ?? state.rightEyeTreshold;
      state.index = config.index ?? state.index;
      state.msPerCapture = config.msPerCapture ?? state.msPerCapture;
      state.pattern = config.pattern ?? state.pattern;
      state.mockPattern = config.mockPattern ?? state.mockPattern;
      state.threshold = config.threshold ?? state.threshold;
      state.calibrations = config.calibrations ?? state.calibrations;
      state.fromDashboard = config.fromDashboard ?? state.fromDashboard;
    },
    setThreshold(state, newThreshold) {
      state.threshold = newThreshold;
    },
    setCalibName(state, newCalibName) {
      state.calibName = newCalibName;
    },
    setStudyId(state, newStudyId) {
      state.studyId = newStudyId;
    },
    setUserId(state, newUserId) {
      state.userId = newUserId;
    },
    setSamplePerPoint(state, newSamplePerPoint) {
      state.samplePerPoint = newSamplePerPoint;
    },
    setRadius(state, newRadius) {
      state.radius = newRadius;
    },
    setOffset(state, newOffset) {
      state.offset = newOffset;
    },
    setPointNumber(state, newPointNumber) {
      state.pointNumber = newPointNumber;
    },
    setPattern(state, newPattern) {
      state.pattern = newPattern;
    },
    setMockPatternElement(state, newPatternLike) {
      const index = state.mockPattern.findIndex(
        (p) => p.x === newPatternLike.x && p.y === newPatternLike.y
      );
      if (index === -1) {
        state.mockPattern.push(newPatternLike);
      } else {
        state.mockPattern.splice(index, 1);
      }
    },
    setMockPattern(state, newMockPattern) {
      state.mockPattern = newMockPattern;
    },
    setBackgroundColor(state, newBackgroundColor) {
      state.backgroundColor = newBackgroundColor;
    },
    setPointColor(state, newPointColor) {
      state.pointColor = newPointColor;
    },
    setCustomColors(state, newCustomColors) {
      state.customColors = newCustomColors;
    },
    setModels(state, newModels) {
      state.models = newModels;
    },
    setBlinkFilter(state, newBlinkFilter) {
      state.blinkFilter = newBlinkFilter;
    },
    setLeftTreshold(state, newLeftTreshold) {
      state.leftEyeTreshold = newLeftTreshold;
    },
    setRightTreshold(state, newRightTreshold) {
      state.rightEyeTreshold = newRightTreshold;
    },
    setIndex(state, newIndex) {
      state.index = newIndex;
    },
    setMsPerCapture(state, newMsPerCapture) {
      state.msPerCapture = newMsPerCapture;
    },
    setCalibrations(state, newCalibrations) {
      state.calibrations = newCalibrations;
    },
    setFromDashboard(state, newFromDashboard) {
      state.fromDashboard = newFromDashboard;
    },
    setRuntimeData(state, payload) {
      state.runtime.circleIrisPoints = payload.circleIrisPoints;
      state.runtime.calibPredictionPoints = payload.calibPredictionPoints;
      state.runtime.usedPattern = payload.usedPattern;
    },

    setCalibrationFinished(state, value) {
      state.runtime.finished = value;
    },

    resetRuntime(state) {
      state.runtime.circleIrisPoints = [];
      state.runtime.calibPredictionPoints = [];
      state.runtime.usedPattern = [];
      state.runtime.finished = false;
    },
    setCalibrationPattern(state, adapted) {
      state.runtime.usedPattern = adapted;
    },
    resetAll(state) {
      state.calibName = "";
      state.pointNumber = 9;
      state.samplePerPoint = 90;
      state.radius = 20;
      state.offset = 100;
      state.backgroundColor = "#FFFFFFFF";
      state.pointColor = "#000000FF";
      state.customColors = false;
      state.models = "Linear Regression";
      state.blinkFilter = true;
      state.leftEyeTreshold = 5;
      state.rightEyeTreshold = 5;
      state.index = 0;
      state.msPerCapture = 100;
      state.pattern = [];
      state.mockPattern = [];
      state.threshold = 200;
      state.calibrations = [];
      state.fromDashboard = false;
    },
  },
  actions: {
    generateMockPattern(width, height, offset = 100) {
      const positions = [];
      const cols = 3;
      const rows = 3;

      const usableWidth = width - 2 * offset;
      const usableHeight = height - 2 * offset;

      const stepX = usableWidth / (cols - 1);
      const stepY = usableHeight / (rows - 1);

      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          positions.push({
            x: offset + j * stepX,
            y: offset + i * stepY,
          });
        }
      }

      return positions;
    },
    async saveCalib(context) {
      const state = context.state;
      const db = firebase.firestore();
      const calibrationData = { ...state };
      delete calibrationData.calibrations;
      const modelComparison =
        context.rootState?.predict?.calibValidationResult?.model_comparison ||
        null;
      if (modelComparison) {
        calibrationData.modelComparison = modelComparison;
      }
      try {
        const calibrationsCollection = db.collection("calibrations");
        await calibrationsCollection.add(calibrationData);
        console.log("Data successfully saved to calibrations collection!");
        context.dispatch("getAllCalibs");
      } catch (error) {
        console.error("Error saving data to calibrations collection:", error);
      }
    },
    async finishCalibration({ state, dispatch }) {
      console.log("[Calibration] finishCalibration started");

      const screenHeight = window.screen.height;
      const screenWidth = window.screen.width;

      let predictions = await dispatch("sendData", {
        fromRuxailab: state.fromDashboard,
        circleIrisPoints: state.runtime.circleIrisPoints,
        calibPredictionPoints: state.runtime.calibPredictionPoints,
        screenHeight,
        screenWidth,
        k: state.pointNumber,
        threshold: state.threshold,
        studyId: state.studyId,
        userId: state.userId,
      });

      if (typeof predictions === "string") {
        predictions = JSON.parse(predictions.replace(/NaN/g, "1"));
      }

      state.runtime.usedPattern.forEach((p) => {
        const data =
          predictions[p.x.toString().split(".")[0]]?.[
            p.y.toString().split(".")[0]
          ];

        if (data) {
          p.precision = data.PrecisionSD ? Number(data.PrecisionSD).toFixed(2) : "0.00";
          p.accuracy = data.Accuracy ? Number(data.Accuracy).toFixed(2) : "0.00";
          p.predictionX = data.predicted_x || [];
          p.predictionY = data.predicted_y || [];
        } else {
          p.precision = "0.00";
          p.accuracy = "0.00";
          p.predictionX = [];
          p.predictionY = [];
        }
      });

      console.log("[Calibration] finishCalibration done");

      return true;
    },
    async selectCalib({ commit }, calibData) {
      const pattern = calibData.pattern || [];

      commit("setThreshold", calibData.threshold);
      commit("setCalibName", calibData.calibName);
      commit("setSamplePerPoint", calibData.samplePerPoint);
      commit("setRadius", calibData.radius);
      commit("setOffset", calibData.offset);
      commit("setPointNumber", calibData.pointNumber);
      commit("setPattern", pattern);
      commit("setMockPattern", calibData.mockPattern);
      commit("setBackgroundColor", calibData.backgroundColor);
      commit("setPointColor", calibData.pointColor);
      commit("setCustomColors", calibData.customColors);
      commit("setModels", calibData.models);
      commit("setBlinkFilter", calibData.blinkFilter);
      commit("setLeftTreshold", calibData.leftTreshold);
      commit("setRightTreshold", calibData.rightTreshold);
      commit("setIndex", calibData.index);
      commit("setMsPerCapture", calibData.msPerCapture);
      commit("setCalibrationPattern", pattern);
      commit("setRuntimeData", {
        usedPattern: pattern,
        circleIrisPoints: calibData.circleIrisPoints || [],
        calibPredictionPoints: calibData.calibPredictionPoints || [],
      });
      commit(
        "setCalibValidationResult",
        calibData.modelComparison
          ? { model_comparison: calibData.modelComparison }
          : null
      );

      router.push("/postCalibration");
    },
    async getAllCalibs({ commit }) {
      try {
        const db = firebase.firestore();
        const calibrationsCollection = await db
          .collection("calibrations")
          .get();

        const calibrations = [];
        calibrationsCollection.docs.forEach((doc) => {
          const data = doc.data();
          const pattern = Array.isArray(data.pattern) ? data.pattern : [];

          const averageFor = (field) => {
            if (pattern.length === 0) return 0;
            const total = pattern.reduce((sum, element) => {
              const value = Number(element && element[field]);
              return sum + (Number.isFinite(value) ? value : 0);
            }, 0);
            return total / pattern.length;
          };

          calibrations.push({
            id: doc.id,
            model: data.models,
            ...data,
            averageAccuracy: averageFor("accuracy"),
            averagePrecision: averageFor("precision"),
          });
        });

        commit("setCalibrations", calibrations);
      } catch (error) {
        console.error("Error getting calibrations:", error);
        throw error;
      }
    },
    async deleteCalib({ dispatch }, calib) {
      try {
        const db = firebase.firestore();
        const calibrationsCollection = db.collection("calibrations");
        await calibrationsCollection.doc(calib.id).delete();
        dispatch("getAllCalibs");
      } catch (error) {
        console.error("Error deleting calibration:", error);
        return { success: false, message: "Failed to delete calibration" };
      }
    },
    async sendData(context, data) {
      let formData = new FormData();

      formData.append("from_ruxailab", JSON.stringify(!!data.fromRuxailab));

      formData.append("file_name", JSON.stringify(context.state.calibName));
      formData.append("study_id", JSON.stringify(context.state.studyId));
      formData.append("user_id", JSON.stringify(context.state.userId));
      formData.append(
        "fixed_circle_iris_points",
        JSON.stringify(data.circleIrisPoints)
      );
      formData.append(
        "calib_circle_iris_points",
        JSON.stringify(data.calibPredictionPoints)
      );
      formData.append("screen_height", JSON.stringify(data.screenHeight));
      formData.append("screen_width", JSON.stringify(data.screenWidth));
      formData.append("k", JSON.stringify(data.k));
      formData.append("model", JSON.stringify(context.state.models));
      const res = await axios.post(`/api/session/calib_validation`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });
      return res.data;
      // console.log(res);
    },
  },
};
