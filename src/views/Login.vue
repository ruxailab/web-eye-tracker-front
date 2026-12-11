<template>
  <div>
    <Toolbar />
    <v-container>
      <v-row justify="center">
        <v-col cols="12" sm="8" md="5">
          <v-card class="pa-6 mt-12">
            <v-card-title>{{ register ? 'Create account' : 'Sign in' }}</v-card-title>
            <v-alert v-if="error" type="error" dense>{{ error }}</v-alert>
            <v-form @submit.prevent="submit">
              <v-text-field v-model="email" label="Email" type="email" required />
              <v-text-field v-model="password" label="Password" type="password" required />
              <v-btn color="primary" type="submit" :loading="loading">
                {{ register ? 'Create account' : 'Sign in' }}
              </v-btn>
              <v-btn text @click="register = !register">
                {{ register ? 'Already have an account?' : 'Create account' }}
              </v-btn>
            </v-form>
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>

<script>
import firebase from 'firebase/app'
import 'firebase/auth'
import Toolbar from '@/components/general/Toolbar.vue'

export default {
  components: { Toolbar },
  data() {
    return {
      email: '',
      password: '',
      register: false,
      loading: false,
      error: this.$route.query.error === 'integration'
        ? 'Could not authorize the calibration. Please reopen it from RUXAILAB.'
        : this.$route.query.error === 'auth' ? 'Could not restore your session.' : '',
    }
  },
  methods: {
    async submit() {
      this.loading = true
      this.error = ''
      try {
        const auth = firebase.auth()
        if (this.register) {
          await auth.createUserWithEmailAndPassword(this.email.trim(), this.password)
        } else {
          await auth.signInWithEmailAndPassword(this.email.trim(), this.password)
        }
        const redirect = this.$route.query.redirect
        await this.$router.push(typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')
          ? redirect : '/dashboard')
      } catch (error) {
        this.error = error.message
      } finally {
        this.loading = false
      }
    },
  },
}
</script>
