<template>
  <v-card outlined class="pa-4">
    <v-alert v-if="error" type="error" dense>{{ error }}</v-alert>
    <v-card-title class="px-1">
      Calibrations
      <v-spacer></v-spacer>
      <v-text-field v-model="search" append-icon="mdi-magnify" label="Search" single-line hide-details outlined
        dense></v-text-field>
    </v-card-title>
    <v-row class="mx-0" dense>
      <v-col cols="12" sm="6" md="3">
        <v-select v-model="filters.origin" :items="filterOptions.origin" label="Origin" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-autocomplete v-model="filters.model" :items="filterOptions.model" label="Model" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select v-model="filters.pointNumber" :items="filterOptions.pointNumber" label="Point Number" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-autocomplete v-model="filters.studyId" :items="filterOptions.studyId" label="Study ID" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-select v-model="filters.details" :items="filterOptions.details" label="Details" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="filters.fromDate" type="date" label="Created from" outlined dense clearable hide-details />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-text-field v-model="filters.toDate" type="date" label="Created to" outlined dense clearable
          :error-messages="invalidDateRange ? 'End date must be on or after start date.' : []" />
      </v-col>
      <v-col cols="12" sm="6" md="3">
        <v-btn text @click="clearFilters">Clear filters</v-btn>
      </v-col>
    </v-row>
    <v-data-table :headers="headers" :items="filteredCalibrations" :loading="tableLoading">
      <template v-slot:item="{ item }">
        <tr>
          <td v-for="(header, index) in headers" :key="index">
            <template v-if="header.value === 'actions'">
              <v-btn icon color="black" :disabled="!canView(item) || !!openingId" :loading="openingId === item.id"
                :title="detailStatus(item)"
                @click="select(item)">
                <v-icon>mdi-eye</v-icon>
              </v-btn>
              <v-btn v-if="item.source === 'standalone' && item.ownership === 'Mine'" icon color="black" @click="deleteItem(item)">
                <v-icon>mdi-delete</v-icon>
              </v-btn>
            </template>
            <v-chip v-else-if="header.value === 'origin'" :color="originColor(item)" small label dark>
              {{ calibrationOrigin(item) }}
            </v-chip>
            <template v-else>
              {{ header.value === 'detailStatus' ? detailStatus(item) : header.value === 'createdAt' ? formatCreatedAt(item.createdAt) : formatTableValue(item[header.value], header.value) }}
            </template>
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

function compareNumbers(a, b) {
  const toNumber = (value) => {
    if (value == null || (typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'string' && !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const left = toNumber(a);
  const right = toNumber(b);
  if (left === right) return 0;
  if (left === null) return -1;
  if (right === null) return 1;
  return left - right;
}

function compareTimestamps(a, b) {
  const millis = (value) => typeof value?.toMillis === 'function' ? value.toMillis() : null;
  return compareNumbers(millis(a), millis(b));
}

export default {
  data() {
    return {
      search: "",
      filters: {
        origin: null, model: null, pointNumber: null, studyId: null, details: null,
        fromDate: null, toDate: null,
      },
      tableLoading: false,
      error: '',
      openingId: null,
      unsubscribe: null,
      headers: [
        { text: 'Name', value: 'calibName' },
        { text: 'Created at', value: 'createdAt', sort: compareTimestamps },
        { text: 'Origin', value: 'origin', sortable: false },
        { text: 'Participant', value: 'ownership' },
        { text: 'Study ID', value: 'studyId' },
        { text: 'Point Number', value: 'pointNumber', sort: compareNumbers },
        { text: 'Model', value: 'model' },
        { text: 'Average Accuracy (px)', value: 'averageAccuracy', sort: compareNumbers },
        { text: 'Average Precision (px)', value: 'averagePrecision', sort: compareNumbers },
        { text: 'Details', value: 'detailStatus', sortable: false },
        { text: 'Actions', value: 'actions', sortable: false },
      ],
    };
  },
  computed: {
    calibrations() {
      return this.$store.state.calibration.calibrations
    },
    filterOptions() {
      return Object.fromEntries(['origin', 'model', 'pointNumber', 'studyId', 'details'].map((field) => {
        const values = new Set(this.calibrations.map((calibration) => this.filterValue(calibration, field)));
        const options = Array.from(values, (value) => ({
          text: value === null ? 'No data' : value,
          value: JSON.stringify(value),
        }));
        options.sort((a, b) => a.value === 'null' ? 1 : b.value === 'null' ? -1 :
          a.text.localeCompare(b.text, undefined, { numeric: true }));
        return [field, options];
      }));
    },
    invalidDateRange() {
      return !!(this.filters.fromDate && this.filters.toDate && this.filters.fromDate > this.filters.toDate);
    },
    filteredCalibrations() {
      const searchTerm = this.search.toLowerCase();
      if (this.invalidDateRange) return [];
      return this.calibrations.filter((calibration) => {
        const matchesSearch = !searchTerm ||
          this.calibrationOrigin(calibration).toLowerCase().includes(searchTerm) ||
          Object.values(calibration).some((value) => String(value).toLowerCase().includes(searchTerm));
        const matchesFilters = ['origin', 'model', 'pointNumber', 'studyId', 'details'].every((field) =>
          this.filters[field] == null || this.filters[field] === JSON.stringify(this.filterValue(calibration, field))
        );
        if (!matchesSearch || !matchesFilters) return false;
        if (!this.filters.fromDate && !this.filters.toDate) return true;
        const date = this.calibrationDate(calibration.createdAt);
        return date !== null && (!this.filters.fromDate || date >= this.filters.fromDate) &&
          (!this.filters.toDate || date <= this.filters.toDate);
      });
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
    filterValue(calibration, field) {
      const value = field === 'origin' ? this.calibrationOrigin(calibration) :
        field === 'details' ? this.detailStatus(calibration) : calibration[field];
      return value == null || (typeof value === 'string' && !value.trim()) ? null : String(value);
    },
    calibrationDate(timestamp) {
      if (!timestamp || typeof timestamp.toDate !== 'function') return null;
      const date = timestamp.toDate();
      if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
      return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')].join('-');
    },
    clearFilters() {
      this.search = '';
      Object.keys(this.filters).forEach((field) => { this.filters[field] = null; });
    },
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
      return date instanceof Date && !Number.isNaN(date.getTime())
        ? date.toLocaleString('pt-BR', {
          day: '2-digit', month: '2-digit', year: 'numeric',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        })
        : '-';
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
    formatTableValue(value, field) {
      if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
        return "-";
      }

      if (field === 'studyId') return value;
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
