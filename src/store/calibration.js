import axios from 'axios';
import firebase from 'firebase/app';
import 'firebase/firestore';
import router from '@/router';

const irisFields = ["left_iris_x", "left_iris_y", "right_iris_x", "right_iris_y"];
const fixedFields = [...irisFields, "point_x", "point_y"];

export function canRecalculateCalibration(calibration) {
  const fixedPoints = calibration.fixedPoints ?? calibration.runtime?.circleIrisPoints;
  const calibPoints = calibration.calibPoints ?? calibration.runtime?.calibPredictionPoints;
  const k = calibration.k ?? calibration.pointNumber;
  const screenWidth = calibration.screenWidth ?? calibration.runtime?.sourceScreen?.width;
  const screenHeight = calibration.screenHeight ?? calibration.runtime?.sourceScreen?.height;
  const model = calibration.model ?? calibration.models;
  const validPoints = (points, fields) =>
    Array.isArray(points) && points.length > 0 &&
    points.every((point) => point && fields.every(
      (field) => typeof point[field] === "number" && Number.isFinite(point[field])
    ));
  return validPoints(fixedPoints, fixedFields) &&
    validPoints(calibPoints, irisFields) &&
    Number.isInteger(k) && k > 0 &&
    Number.isFinite(screenWidth) && screenWidth > 0 &&
    Number.isFinite(screenHeight) && screenHeight > 0 &&
    typeof model === "string" && model.trim().length > 0;
}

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
    sourceCalibration: null,
    runtime: {
      circleIrisPoints: [],
      calibPredictionPoints: [],
      usedPattern: [],
      finished: false,
      sourceScreen: null,
    },
    studyId: null,
    userId: null,
    integrationToken: null,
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
      state.sourceCalibration = config.sourceCalibration ?? null;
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
    setIntegrationToken(state, token) {
      state.integrationToken = token;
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
    setSourceCalibration(state, sourceCalibration) {
      state.sourceCalibration = sourceCalibration;
    },
    setRuntimeData(state, payload) {
      state.runtime.circleIrisPoints = payload.circleIrisPoints;
      state.runtime.calibPredictionPoints = payload.calibPredictionPoints;
      state.runtime.usedPattern = payload.usedPattern;
      state.runtime.sourceScreen = payload.sourceScreen ?? null;
    },

    setCalibrationFinished(state, value) {
      state.runtime.finished = value;
    },

    resetRuntime(state) {
      state.runtime.circleIrisPoints = [];
      state.runtime.calibPredictionPoints = [];
      state.runtime.usedPattern = [];
      state.runtime.finished = false;
      state.runtime.sourceScreen = null;
    },
    setCalibrationPattern(state, adapted) {
      state.pattern = adapted;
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
      state.sourceCalibration = null;
      state.studyId = null;
      state.userId = null;
      state.integrationToken = null;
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
      const user = firebase.auth().currentUser;
      if (!user || user.isAnonymous) {
        throw new Error("Sign in to save a calibration");
      }
      const calibrationData = {
        ...state,
        userId: user.uid,
        studyId: null,
        source: "standalone",
      };
      delete calibrationData.calibrations;
      delete calibrationData.integrationToken;
      delete calibrationData.sourceCalibration;
      const modelComparison =
        context.rootState?.predict?.calibValidationResult?.model_comparison ||
        null;
      if (modelComparison) {
        calibrationData.modelComparison = modelComparison;
      }
      try {
        const calibrationsCollection = db.collection("calibrations");
        const source = state.sourceCalibration;
        if (source) {
          if (typeof source.id !== "string" || !source.id || source.id.includes("/") ||
              source.source !== "standalone" || source.studyId != null || source.userId !== user.uid) {
            throw new Error("Only your own standalone calibration can be updated");
          }
          delete calibrationData.userId;
          delete calibrationData.studyId;
          delete calibrationData.source;
          calibrationData.modelComparison = modelComparison;
          calibrationData.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
          await calibrationsCollection.doc(source.id).update(calibrationData);
        } else {
          calibrationData.createdAt = firebase.firestore.FieldValue.serverTimestamp();
          const created = await calibrationsCollection.add(calibrationData);
          context.commit("setSourceCalibration", {
            id: created.id, source: "standalone", studyId: null, userId: user.uid,
          });
        }
        console.log("Data successfully saved to calibrations collection!");
      } catch (error) {
        console.error("Error saving data to calibrations collection:", error);
        throw error;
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
          p.precision = data.PrecisionSD == null ? null : Number(data.PrecisionSD).toFixed(2);
          p.accuracy = data.Accuracy == null ? null : Number(data.Accuracy).toFixed(2);
          p.predictionX = data.predicted_x || [];
          p.predictionY = data.predicted_y || [];
        } else {
          p.precision = null;
          p.accuracy = null;
          p.predictionX = [];
          p.predictionY = [];
        }
      });

      console.log("[Calibration] finishCalibration done");

      return true;
    },
    async selectCalib({ commit, dispatch }, calibData) {
      let pattern = Array.isArray(calibData.pattern) ? calibData.pattern : [];
      const hasPattern = pattern.length > 0;
      const savedComparison = calibData.modelComparison ?? null;
      let result = null;
      const savedScreen = calibData.runtime?.sourceScreen;
      const validScreen = (screen) => Number.isFinite(screen?.width) && screen.width > 0 &&
        Number.isFinite(screen?.height) && screen.height > 0;
      const topLevelScreen = { width: calibData.screenWidth, height: calibData.screenHeight };
      let sourceScreen = validScreen(savedScreen) ? savedScreen :
        (validScreen(topLevelScreen) ? topLevelScreen : null);
      const canRecalculate = canRecalculateCalibration(calibData);
      if (!hasPattern && !canRecalculate) {
        throw new Error("Calibration data is incomplete and cannot be recalculated");
      }
      if (!hasPattern || (!savedComparison && canRecalculate)) {
        const pickFields = (point, fields) => Object.fromEntries(
          fields.map((field) => [field, point[field]])
        );
        const fixedPoints = (calibData.fixedPoints ?? calibData.runtime.circleIrisPoints)
          .map((point) => pickFields(point, fixedFields));
        const calibPoints = (calibData.calibPoints ?? calibData.runtime.calibPredictionPoints)
          .map((point) => pickFields(point, irisFields));
        const screenWidth = calibData.screenWidth ?? calibData.runtime.sourceScreen.width;
        const screenHeight = calibData.screenHeight ?? calibData.runtime.sourceScreen.height;
        const recalculated = await dispatch("sendData", {
          fromRuxailab: false,
          fileName: `calibration_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          userId: null,
          studyId: null,
          model: calibData.model ?? calibData.models,
          circleIrisPoints: fixedPoints,
          calibPredictionPoints: calibPoints,
          screenWidth,
          screenHeight,
          k: calibData.k ?? calibData.pointNumber,
        });
        if (!recalculated || typeof recalculated !== "object" || Array.isArray(recalculated)) {
          throw new Error("Invalid response while recalculating calibration");
        }
        result = hasPattern
          ? (recalculated.model_comparison ? { model_comparison: recalculated.model_comparison } : null)
          : recalculated;
        if (!hasPattern) {
          const points = new Map();
          fixedPoints.forEach(({ point_x, point_y }) => {
            const key = JSON.stringify([point_x, point_y]);
            if (!points.has(key)) points.set(key, { rawX: point_x, rawY: point_y });
          });
          sourceScreen = { width: screenWidth, height: screenHeight };
          pattern = Array.from(points.values(), (point) => ({
            ...point,
            x: point.rawX,
            y: point.rawY,
            predictionX: [],
            predictionY: [],
            precision: null,
            accuracy: null,
          }));
          const matchedPoints = pattern.map(({ rawX, rawY }) =>
            result[String(rawX).split(".")[0]]?.[String(rawY).split(".")[0]]
          ).filter((point) => point != null);
          const valid = matchedPoints.length > 0 && matchedPoints.every((point) =>
            Array.isArray(point.predicted_x) && Array.isArray(point.predicted_y) &&
              point.predicted_x.length > 0 && point.predicted_x.length === point.predicted_y.length &&
              point.predicted_x.every(Number.isFinite) && point.predicted_y.every(Number.isFinite)
          );
          if (!valid) throw new Error("Recalculation returned invalid or missing points");
        }
      }
      if (savedComparison) result = { ...result, model_comparison: savedComparison };

      commit("setThreshold", calibData.threshold ?? 200);
      commit("setCalibName", calibData.calibName);
      commit("setSamplePerPoint", calibData.samplePerPoint ?? 90);
      commit("setRadius", calibData.radius ?? 20);
      commit("setOffset", calibData.offset ?? 100);
      commit("setPointNumber", calibData.pointNumber ?? calibData.k);
      commit("setPattern", pattern);
      commit("setMockPattern", calibData.mockPattern ?? []);
      commit("setBackgroundColor", calibData.backgroundColor ?? "#FFFFFFFF");
      commit("setPointColor", calibData.pointColor ?? "#000000FF");
      commit("setCustomColors", calibData.customColors ?? false);
      commit("setModels", calibData.models ?? calibData.model);
      commit("setBlinkFilter", calibData.blinkFilter ?? true);
      commit("setLeftTreshold", calibData.leftEyeTreshold ?? 5);
      commit("setRightTreshold", calibData.rightEyeTreshold ?? 5);
      commit("setIndex", calibData.index ?? 0);
      commit("setMsPerCapture", calibData.msPerCapture ?? 100);
      commit("setCalibrationPattern", pattern);
      commit("setRuntimeData", {
        usedPattern: pattern,
        circleIrisPoints: calibData.runtime?.circleIrisPoints ?? calibData.fixedPoints ?? [],
        calibPredictionPoints: calibData.runtime?.calibPredictionPoints ?? calibData.calibPoints ?? [],
        sourceScreen,
      });
      commit("setCalibValidationResult", result);
      commit("setSourceCalibration", {
        id: calibData.id ?? null,
        source: calibData.source ?? null,
        studyId: calibData.studyId ?? null,
        userId: calibData.userId ?? null,
      });
      commit("setFromDashboard", true);
      await router.push("/postCalibration");
    },
    async getAllCalibs({ commit }) {
      try {
        const db = firebase.firestore();
        const user = firebase.auth().currentUser;
        if (!user || user.isAnonymous) throw new Error("Sign in to view calibrations");
        const uid = user.uid;
        const collection = db.collection("calibrations");
        const [own, studies] = await Promise.all([
          collection.where("userId", "==", uid).get(),
          db.collection("tests").where("testAdmin.userDocId", "==", uid).get(),
        ]);
        const documents = new Map(own.docs.map((doc) => [doc.id, doc]));
        for (let i = 0; i < studies.docs.length; i += 10) {
          const snapshots = await Promise.all(studies.docs.slice(i, i + 10).map((study) =>
            collection.where("studyId", "==", study.id).get()
          ));
          snapshots.forEach((snapshot) => snapshot.docs.forEach((doc) => documents.set(doc.id, doc)));
        }
        const currentUser = firebase.auth().currentUser;
        if (!currentUser || currentUser.isAnonymous || currentUser.uid !== uid) {
          throw new Error("Authentication changed while loading calibrations");
        }
        const calibrations = Array.from(documents.values(), (doc) => {
          const data = doc.data();
          const pattern = Array.isArray(data.pattern) ? data.pattern : [];
          const average = (field) => {
            const values = pattern
              .map((point) => point?.[field])
              .filter((value) => value != null && value !== "" && Number.isFinite(Number(value)))
              .map(Number);
            return values.length
              ? values.reduce((total, value) => total + value, 0) / values.length
              : null;
          };

          return {
            ...data,
            id: doc.id,
            calibName: data.calibName || data.sessionId || "",
            pointNumber: data.pointNumber ?? data.k,
            model: data.models ?? data.model,
            ownership: data.userId === uid ? "Mine" :
              (typeof data.userId === "string" && data.userId.trim() ? "Participant" : null),
            averageAccuracy: average("accuracy"),
            averagePrecision: average("precision"),
          };
        }).sort((a, b) => {
          const createdAtMillis = (calibration) => {
            const timestamp = calibration.createdAt;
            const millis = typeof timestamp?.toMillis === "function" ? timestamp.toMillis() : null;
            return Number.isFinite(millis) ? millis : -Infinity;
          };
          const aTime = createdAtMillis(a);
          const bTime = createdAtMillis(b);
          return aTime === bTime ? 0 : aTime > bTime ? -1 : 1;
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
        await dispatch("getAllCalibs");
      } catch (error) {
        console.error("Error deleting calibration:", error);
        throw error;
      }
    },
    async sendData(context, data) {
      if (data.fromRuxailab && !context.state.integrationToken) {
        throw new Error("Calibration authorization is missing");
      }
      let formData = new FormData();

      formData.append("from_ruxailab", JSON.stringify(!!data.fromRuxailab));

      formData.append("file_name", JSON.stringify(data.fileName ?? context.state.calibName));
      formData.append("study_id", JSON.stringify(data.studyId !== undefined ? data.studyId : context.state.studyId));
      formData.append("user_id", JSON.stringify(data.userId !== undefined ? data.userId : context.state.userId));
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
      formData.append("model", JSON.stringify(data.model ?? context.state.models));
      const res = await axios.post(`/api/session/calib_validation`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          ...(data.fromRuxailab
            ? { Authorization: `Bearer ${context.state.integrationToken}` }
            : {}),
        },
      });
      return res.data;
      // console.log(res);
    },
  },
};
