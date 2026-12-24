<template>
  <v-app-bar dark dense>
    <router-link to="/" class="toolbar-title">
      <v-app-bar-title>Eye Lab - Calibration Tool</v-app-bar-title>
    </router-link>
    <v-spacer />
    <span v-if="user && !user.isAnonymous && user.email" class="user-identity"
      :title="`Signed in as ${user.email}`" :aria-label="`Signed in as ${user.email}`">
      <span class="user-label" aria-hidden="true">Signed in as:</span>
      <v-icon class="user-icon" small aria-hidden="true">mdi-account-circle-outline</v-icon>
      <span class="user-email" aria-hidden="true">{{ user.email }}</span>
    </span>
    <v-btn v-if="$route.name !== 'Dashboard' && user && !user.isAnonymous"
      text dark to="/dashboard" class="toolbar-action">
      Dashboard
    </v-btn>
    <v-btn v-if="user && !user.isAnonymous" text dark class="toolbar-action" @click="logout">Logout</v-btn>
    <v-alert v-if="error" type="error" dense>{{ error }}</v-alert>
  </v-app-bar>
</template>

<script>
import firebase from 'firebase/app'
import 'firebase/auth'
import { clearPostCalibrationSession } from '@/services/postCalibrationSession'

export default {
  data() {
    return { user: null, unsubscribe: null, error: '' }
  },
  mounted() {
    this.unsubscribe = firebase.auth().onAuthStateChanged((user) => {
      this.user = user
    })
  },
  beforeDestroy() {
    this.unsubscribe()
  },
  methods: {
    async logout() {
      try {
        await clearPostCalibrationSession()
        await firebase.auth().signOut()
        this.$store.commit('resetAll')
        await this.$router.push('/login')
      } catch (error) {
        console.error('Could not sign out:', error)
        this.error = 'Could not clear the local session or sign out. Please try again.'
      }
    }
  }
}
</script>

<style scoped>
.toolbar-title {
  color: inherit;
  min-width: 0;
  overflow: hidden;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-identity {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 6px;
}

.user-label {
  flex-shrink: 0;
  font-size: 0.875rem;
  opacity: 0.8;
}

.user-icon {
  display: none;
}

.user-email {
  min-width: 0;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 420px) {
  .user-label {
    display: none;
  }

  .user-icon {
    display: inline-flex;
  }

  .toolbar-action.v-btn {
    min-width: 0;
    padding: 0 8px;
  }
}
</style>
