<template>
  <v-app-bar dark dense>
    <div @click="$router.push('/')" style="cursor:pointer">
      <v-app-bar-title>Eye Lab</v-app-bar-title>
    </div>
    <v-spacer />
    <v-btn text dark to="/" v-if="$route.name != 'Dashboard'">
      Home
    </v-btn>
    <v-btn v-if="user && !user.isAnonymous" text dark @click="logout">Logout</v-btn>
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
        clearPostCalibrationSession()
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
