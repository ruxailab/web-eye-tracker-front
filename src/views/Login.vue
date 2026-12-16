<template>
  <div>
    <Toolbar />
    <div class="auth-page">
      <v-card class="auth-card pa-6 pa-sm-8">
        <h1 class="text-h6">{{ register ? 'Create account' : 'Sign in' }}</h1>
        <p class="auth-subtitle">
          {{ register ? 'Fill in your details to get started' : 'Sign in to your account to continue' }}
        </p>

        <v-alert v-if="error" type="error" dense outlined role="alert">{{ error }}</v-alert>
        <v-form ref="form" @submit.prevent="submit">
          <v-text-field
            v-model="email"
            :rules="emailRules"
            :disabled="!!loadingType"
            label="Email"
            type="email"
            placeholder="you@example.com"
            autocomplete="email"
            prepend-inner-icon="mdi-email-outline"
            outlined
          />
          <v-text-field
            v-model="password"
            :rules="passwordRules"
            :disabled="!!loadingType"
            :type="showPassword ? 'text' : 'password'"
            :autocomplete="register ? 'new-password' : 'current-password'"
            label="Password"
            prepend-inner-icon="mdi-lock-outline"
            outlined
          >
            <template v-slot:append>
              <v-btn icon small type="button" :aria-label="showPassword ? 'Hide password' : 'Show password'"
                @click="showPassword = !showPassword">
                <v-icon>{{ showPassword ? 'mdi-eye-off' : 'mdi-eye' }}</v-icon>
              </v-btn>
            </template>
          </v-text-field>

          <div v-if="register && password" class="password-strength mb-5">
            <div class="d-flex justify-space-between mb-1">
              <span class="text-caption">Password strength</span>
              <span class="text-caption font-weight-bold" :class="`${strengthColor}--text`">{{ strengthLabel }}</span>
            </div>
            <v-progress-linear :value="strengthScore / requirements.length * 100" :color="strengthColor"
              height="6" rounded />
            <div v-for="requirement in requirements" :key="requirement.key" class="d-flex align-start mt-1">
              <v-icon :color="requirement.met ? 'success' : 'grey'" size="16" class="mr-1 mt-1">
                {{ requirement.met ? 'mdi-check-circle' : 'mdi-circle-outline' }}
              </v-icon>
              <span class="text-caption" :class="requirement.met ? 'success--text' : 'grey--text text--darken-1'">
                {{ requirement.label }}
              </span>
            </div>
          </div>

          <v-text-field
            v-if="register"
            v-model="confirmPassword"
            :rules="confirmRules"
            :disabled="!!loadingType"
            :type="showConfirmPassword ? 'text' : 'password'"
            label="Confirm password"
            autocomplete="new-password"
            prepend-inner-icon="mdi-lock-outline"
            outlined
          >
            <template v-slot:append>
              <v-btn icon small type="button"
                :aria-label="showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'"
                @click="showConfirmPassword = !showConfirmPassword">
                <v-icon>{{ showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye' }}</v-icon>
              </v-btn>
            </template>
          </v-text-field>
          <v-checkbox v-else v-model="rememberMe" label="Remember me" :disabled="!!loadingType"
            class="mt-0 mb-5" hide-details />
          <v-btn color="primary" type="submit" block min-height="44"
            :loading="loadingType === 'password'" :disabled="!!loadingType">
            {{ register ? 'Create account' : 'Sign in' }}
          </v-btn>
        </v-form>

        <div class="auth-divider my-6">
          <v-divider />
          <span class="text-body-2 grey--text text--darken-1 mx-3">or</span>
          <v-divider />
        </div>
        <v-btn outlined block min-height="44" :loading="loadingType === 'google'"
          :disabled="!!loadingType" @click="signInWithGoogle">
          <v-icon left>mdi-google</v-icon>
          Continue with Google
        </v-btn>
        <div class="text-center mt-6 text-body-2">
          <span class="grey--text text--darken-1">
            {{ register ? 'Already have an account?' : "Don't have an account?" }}
          </span>
          <v-btn text small color="primary" :disabled="!!loadingType" @click="toggleRegister">
            {{ register ? 'Sign in' : 'Create account' }}
          </v-btn>
        </div>
      </v-card>
    </div>
  </div>
</template>

<script>
import firebase from 'firebase/app'
import 'firebase/auth'
import 'firebase/firestore'
import Toolbar from '@/components/general/Toolbar.vue'
import { getPasswordRequirements } from '@/services/passwordPolicy'

function isValidEmail(value) {
  const email = typeof value === 'string' ? value.trim() : ''
  const at = email.indexOf('@')
  const dot = email.indexOf('.', at + 2)
  return !!email && !email.includes(' ') && at > 0 &&
    email.indexOf('@', at + 1) === -1 && dot !== -1 && dot < email.length - 1
}

export default {
  components: { Toolbar },
  data() {
    return {
      email: '',
      password: '',
      confirmPassword: '',
      register: false,
      rememberMe: true,
      showPassword: false,
      showConfirmPassword: false,
      loadingType: '',
      error: this.$route.query.error === 'integration'
        ? 'Could not authorize the calibration. Please reopen it from RUXAILAB.'
        : this.$route.query.error === 'auth' ? 'Could not restore your session.' : '',
    }
  },
  computed: {
    emailRules() {
      return [
        (value) => !!value || 'Email is required',
        (value) => isValidEmail(value) || 'Enter a valid email address',
      ]
    },
    passwordRules() {
      return [(value) => {
        if (!value) return 'Password is required'
        if (!this.register) return true
        const unmet = getPasswordRequirements(value, this.email).find((requirement) => !requirement.met)
        return unmet ? unmet.label : true
      }]
    },
    confirmRules() {
      return [
        (value) => !!value || 'Please confirm your password',
        (value) => value === this.password || 'Passwords do not match',
      ]
    },
    requirements() {
      return getPasswordRequirements(this.password, this.email)
    },
    strengthScore() {
      return this.requirements.filter((requirement) => requirement.met).length
    },
    strengthLabel() {
      if (this.strengthScore === 0) return 'Very weak'
      if (this.strengthScore <= 2) return 'Weak'
      if (this.strengthScore <= 4) return 'Fair'
      if (this.strengthScore === 5) return 'Good'
      return 'Strong'
    },
    strengthColor() {
      if (this.strengthScore <= 2) return 'error'
      if (this.strengthScore <= 4) return 'warning'
      if (this.strengthScore === 5) return 'info'
      return 'success'
    },
  },
  methods: {
    toggleRegister() {
      this.register = !this.register
      this.confirmPassword = ''
      this.error = ''
      this.$refs.form.resetValidation()
    },
    async setPersistence(auth) {
      const persistence = this.register || this.rememberMe
        ? firebase.auth.Auth.Persistence.LOCAL
        : firebase.auth.Auth.Persistence.SESSION
      await auth.setPersistence(persistence)
    },
    async redirectAfterSignIn() {
      const redirect = this.$route.query.redirect
      await this.$router.push(typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')
        ? redirect : '/dashboard')
    },
    showAuthError(error) {
      if (error.code === 'auth/account-exists-with-different-credential') {
        this.error = 'An account already exists with this email using another sign-in method.'
      } else {
        this.error = error.message || 'Authentication failed. Please try again.'
      }
    },
    async submit() {
      if (this.loadingType || !this.$refs.form.validate()) return
      this.loadingType = 'password'
      this.error = ''
      try {
        const auth = firebase.auth()
        await this.setPersistence(auth)
        const email = this.email.trim().toLowerCase()
        if (this.register) {
          const credential = await auth.createUserWithEmailAndPassword(email, this.password)
          const user = credential.user
          await firebase.firestore().collection('users').doc(user.uid).set({
            email: user.email,
            accessLevel: 1,
          })
        } else {
          await auth.signInWithEmailAndPassword(email, this.password)
        }
        await this.redirectAfterSignIn()
      } catch (error) {
        this.showAuthError(error)
      } finally {
        this.loadingType = ''
      }
    },
    async signInWithGoogle() {
      if (this.loadingType) return
      this.loadingType = 'google'
      this.error = ''
      try {
        const auth = firebase.auth()
        await this.setPersistence(auth)
        await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
        await this.redirectAfterSignIn()
      } catch (error) {
        this.showAuthError(error)
      } finally {
        this.loadingType = ''
      }
    },
  },
}
</script>

<style scoped>
.auth-page {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: calc(100vh - 64px);
  padding: 32px 16px;
}

.auth-card {
  width: 100%;
  max-width: 480px;
  border-radius: 12px;
}

.auth-subtitle {
  color: #666;
  margin: 4px 0 24px;
}

.auth-divider {
  display: flex;
  align-items: center;
}
</style>
