<template>
  <v-card outlined class="pa-4">
    <v-alert v-if="error" type="error" dense>{{ error }}</v-alert>
    <v-card-title>
      All Calibrations
      <v-spacer></v-spacer>
      <v-text-field v-model="search" append-icon="mdi-magnify" label="Search" single-line hide-details outlined
        dense></v-text-field>
    </v-card-title>
    <v-data-table :headers="headers" :items="filteredCalibrations" :loading="tableLoading">
      <template v-slot:item="{ item }">
        <tr>
          <td v-for="(header, index) in headers" :key="index">
            <v-chip v-if="header.value === 'origin'" :color="originColor(item)" small label dark>
              {{ calibrationOrigin(item) }}
            </v-chip>
            <template v-else>
              {{ header.value === 'detailStatus' ? detailStatus(item) : header.value === 'createdAt' ? formatCreatedAt(item.createdAt) : formatTableValue(item[header.value]) }}
            </template>
          </td>
          <td>
            <v-btn icon color="black" :disabled="!canView(item) || !!openingId" :loading="openingId === item.id"
              :title="detailStatus(item)"
              @click="select(item)">
              <v-icon>mdi-eye</v-icon>
            </v-btn>
          </td>
          <td>
            <v-btn v-if="item.source === 'standalone'" icon color="black" @click="deleteItem(item)">
              <v-icon>mdi-delete</v-icon>
            </v-btn>
          </td>
        </tr>
      </template>
    </v-data-table>
  </v-card>
</template>

<script>
import firebase from 'firebase/app'
import 'firebase/auth'
import { canRecalculateCalibration } from '@/store/calibration'

export default {
  data() {
    return {
      search: "",
      tableLoading: false,
      error: '',
      openingId: null,
      unsubscribe: null,
      headers: [
        { text: 'Name', value: 'calibName' },
        { text: 'Created at', value: 'createdAt', sortable: false },
        { text: 'Origin', value: 'origin', sortable: false },
        { text: 'Point Number', value: 'pointNumber' },
        { text: 'Model', value: 'model' },
        { text: 'Average Accuracy', value: 'averageAccuracy' },
        { text: 'Average Precision', value: 'averagePrecision' },
        { text: 'Details', value: 'detailStatus', sortable: false },
      ],
    };
  },
  computed: {
    calibrations() {
      return this.$store.state.calibration.calibrations
    },
    filteredCalibrations() {
      const searchTerm = this.search.toLowerCase();
      if (!searchTerm) return this.calibrations;
      return this.calibrations.filter(calibration =>
        this.calibrationOrigin(calibration).toLowerCase().includes(searchTerm) ||
        Object.values(calibration).some(value =>
          String(value).toLowerCase().includes(searchTerm)
        )
      );
    },
  },
  created() {
    this.unsubscribe = firebase.auth().onAuthStateChanged((user) => {
      this.$store.commit('setCalibrations', [])
      if (user && !user.isAnonymous) this.getAllCalibrations()
    })
  },
  beforeDestroy() {
    this.unsubscribe()
  },
  methods: {
    calibrationOrigin(calibration) {
      if (calibration.source === 'standalone') return 'Eye Lab';
      if (calibration.source === 'ruxailab' ||
          (!calibration.source && typeof calibration.studyId === 'string' && calibration.studyId.trim() &&
           typeof calibration.sessionId === 'string' && calibration.sessionId.trim())) return 'RUXAILAB';
      return 'Unknown';
    },
    originColor(calibration) {
      const origin = this.calibrationOrigin(calibration);
      return origin === 'Eye Lab' ? 'teal darken-2' : origin === 'RUXAILAB' ? 'indigo' : 'grey darken-1';
    },
    formatCreatedAt(value) {
      if (!value || typeof value.toDate !== 'function') return '-';
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : '-';
    },
    canView(calibration) {
      return (Array.isArray(calibration.pattern) && calibration.pattern.length > 0) ||
        canRecalculateCalibration(calibration);
    },
    detailStatus(calibration) {
      if (Array.isArray(calibration.pattern) && calibration.pattern.length) return 'Saved';
      return canRecalculateCalibration(calibration) ? 'Recalculated on view' : 'Insufficient data';
    },
    getCalibAvgAccuracy(calibration) {
      const pattern = calibration.pattern;
      let totalAccuracy = 0;
      pattern.forEach(element => {
        totalAccuracy += Number(element.accuracy);
      });

      const avgAccuracy = totalAccuracy / pattern.length;
      return avgAccuracy;
    },
    getCalibAvgPrecision(calibration) {
      const pattern = calibration.pattern;
      let totalPrecision = 0;

      pattern.forEach(element => {
        totalPrecision += Number(element.precision);
      });

      const avgPrecision = totalPrecision / pattern.length;
      return avgPrecision;
    },
    async select(item) {
      this.openingId = item.id
      this.error = ''
      try {
        await this.$store.dispatch('selectCalib', item)
      } catch (error) {
        console.error('Could not open calibration:', error)
        this.error = 'Could not recalculate or open this calibration. Check its data and try again.'
      } finally {
        this.openingId = null
      }
    },
    async getAllCalibrations() {
      this.tableLoading = true;
      try {
        await this.$store.dispatch('getAllCalibs');
        this.error = '';
      } catch (error) {
        console.error('Could not load calibrations:', error);
        this.error = 'Could not load calibrations. Please try again.';
      } finally {
        this.tableLoading = false;
      }
    },
    formatTableValue(value) {
      if (value === null || value === undefined) {
        return "";
      }

      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed.toFixed(2);
      }

      return value;
    },
    async deleteItem(calib) {
      try {
        await this.$store.dispatch('deleteCalib', calib)
        this.error = '';
      } catch (error) {
        console.error('Could not delete calibration:', error);
        this.error = 'Could not delete calibration. Please try again.';
      }
    }
  }
};
</script>
