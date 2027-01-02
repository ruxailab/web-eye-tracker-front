<template>
    <v-dialog v-model="aDialog" max-width="540px" scrollable>
        <v-card class="maincard" ref="draggableCard">
            <v-card-title class="d-flex align-center">
                Calibration settings
                <v-spacer />
                <v-icon class="dragicon" title="Drag to move" @mousedown="startDrag">mdi-drag</v-icon>
            </v-card-title>
            <v-divider />
            <v-card-text>
                <div class="text-subtitle-1 font-weight-medium mt-4">Prediction distance</div>
                <p class="mb-1">
                    Predictions within this distance of their target are shown as within the threshold.
                    Changing it updates the visualization.
                </p>
                <Slider :value="threshold" :min="0" :step="5" :max="1000" label="Distance threshold (px)"
                    @input="updateThreshold" />

                <v-divider class="my-3" />
                <div class="text-subtitle-1 font-weight-medium">Recalibrate</div>
                <v-alert v-if="recalibrationError" type="error" dense>{{ recalibrationError }}</v-alert>
                <v-card outlined class="pa-3 mt-2">
                    <div class="text-subtitle-2">All points</div>
                    <p class="mt-1 mb-2">Start a new calibration for every configured point.</p>
                    <v-btn class="recalibrate-all-button text-none" color="primary" outlined
                        :disabled="saving || recalibrating" :loading="recalibrating"
                        @click="recalibrate">Recalibrate all points</v-btn>
                </v-card>
                <v-card outlined class="pa-3 mt-2">
                    <div class="text-subtitle-2">Selected points</div>
                    <p class="mt-1 mb-2">
                        {{ mockPattern.length }} selected. Record these points again and keep the samples of all
                        other points. Click a point on the board to select it.
                    </p>
                    <v-btn class="recalibrate-selected-button text-none" color="primary" outlined
                        :disabled="saving || recalibrating || !mockPattern.length"
                        @click="recalibrateSelected">Recalibrate selected points</v-btn>
                </v-card>

                <v-divider class="my-3" />
                <div class="text-subtitle-1 font-weight-medium">Save results</div>
                <v-alert v-if="saveError" type="error" dense>{{ saveError }}</v-alert>
                <p v-if="fromDashboard" class="mt-1 mb-0">
                    This calibration is already saved in My Calibrations.
                </p>
                <template v-else>
                    <p v-if="integrated" class="mt-1 mb-2">
                        To submit to Ruxailab, use the button on the results screen.
                        Saving to My Calibrations requires a signed-in Eye Lab account.
                    </p>
                    <p v-else class="mt-1 mb-2">{{ updating ? 'Update the original calibration in My Calibrations.' : 'Save this calibration to My Calibrations.' }}</p>
                    <v-btn class="save-calibration-button text-none" color="primary" :disabled="saving || recalibrating"
                        :loading="saving" @click="save">{{ updating ? 'Update calibration' : 'Save calibration' }}</v-btn>
                </template>
            </v-card-text>
            <v-divider />
            <v-card-actions class="px-4 py-3">
                <v-btn color="error" text class="text-none" :disabled="saving || recalibrating"
                    @click="exitToDashboard">Exit to My Calibrations</v-btn>
                <v-spacer />
                <v-btn color="primary" text class="text-none" :disabled="saving || recalibrating" @click="aDialog = false">Close</v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>


<script>
import Slider from '@/components/general/Slider.vue'
export default {
    components: {
        Slider
    },
    props: {
        configDialog: {
            type: Boolean,
            default: false
        },
        saving: {
            type: Boolean,
            default: false
        },
        recalibrating: {
            type: Boolean,
            default: false
        },
        recalibrationError: {
            type: String,
            default: ''
        },
        updating: {
            type: Boolean,
            default: false
        },
        integrated: {
            type: Boolean,
            default: false
        },
        saveError: {
            type: String,
            default: ''
        }
    },
    data() {
        return {
            aDialog: false,
            isDragging: false,
            hasMoved: false,
            initialMouseX: 0,
            initialMouseY: 0,
            initialCardX: 0,
            initialCardY: 0,
            cardWidth: 0
        }
    },
    watch: {
        configDialog(newDialog) {
            this.aDialog = newDialog
        },
        aDialog(newAdialog) {
            this.$emit('close', newAdialog);
            
            // Reset positioning when modal closes
            if (!newAdialog && this.$refs.draggableCard) {
                this.$nextTick(() => {
                    const cardEl = this.$refs.draggableCard.$el;
                    if (cardEl) {
                        cardEl.style.position = '';
                        cardEl.style.left = '';
                        cardEl.style.top = '';
                        cardEl.style.width = '';
                        cardEl.style.margin = '';
                    }
                });
            }
        },
    },
    computed: {
        threshold() {
            return this.$store.state.calibration.threshold;
        },
        mockPattern() {
            return this.$store.state.calibration.mockPattern
        },
        fromDashboard() {
            return this.$store.state.calibration.fromDashboard
        },
    },
    methods: {
        updateThreshold(value) {
            this.$store.commit('setThreshold', value);
        },
        recalibrate() {
            this.$emit('recalib');
        },
        recalibrateSelected() {
            this.$emit('recalib-selected');
        },
        save() {
            this.$emit('save');
        },
        startDrag(event) {
            this.isDragging = true;
            this.hasMoved = false;
            
            // Store initial mouse position
            this.initialMouseX = event.clientX;
            this.initialMouseY = event.clientY;

            window.addEventListener("mousemove", this.handleDrag);
            window.addEventListener("mouseup", this.endDrag);
            
            // Prevent text selection while dragging
            event.preventDefault();
        },
        handleDrag(event) {
            if (!this.isDragging) return;
            
            const deltaX = event.clientX - this.initialMouseX;
            const deltaY = event.clientY - this.initialMouseY;
            
            // Only start actual dragging if moved more than 5 pixels (helps distinguish clicks from drags)
            const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
            if (distance < 5) return;
            
            const cardEl = this.$refs.draggableCard.$el;
            
            // On first move, set up the card for dragging
            if (!this.hasMoved) {
                this.hasMoved = true;
                const rect = cardEl.getBoundingClientRect();
                this.initialCardX = rect.left;
                this.initialCardY = rect.top;
                this.cardWidth = rect.width;
                
                // Apply fixed positioning
                cardEl.style.position = 'fixed';
                cardEl.style.width = this.cardWidth + 'px';
                cardEl.style.margin = '0';
                cardEl.style.left = this.initialCardX + 'px';
                cardEl.style.top = this.initialCardY + 'px';
            }
            
            // Update position based on mouse movement
            cardEl.style.left = (this.initialCardX + deltaX) + 'px';
            cardEl.style.top = (this.initialCardY + deltaY) + 'px';
        },
        endDrag() {
            window.removeEventListener("mousemove", this.handleDrag);
            window.removeEventListener("mouseup", this.endDrag);
            
            this.isDragging = false;
            
            // If we didn't move, treat it as a click (not a drag)
            if (!this.hasMoved) {
                this.handleClick();
            }
            
            this.hasMoved = false;
        },
        handleClick(event) {
            // This is called when user clicks without dragging
            this.$emit('click', event);
        },
        exitToDashboard() {
            this.$router.push('/dashboard');
        },
    },
    beforeDestroy() {
        window.removeEventListener("mousemove", this.handleDrag);
        window.removeEventListener("mouseup", this.endDrag);
    },
}
</script>


<style>
.maincard {
    box-shadow: 0px 11px 15px -7px rgba(0, 0, 0, 0.2), 0px 24px 38px 3px rgba(0, 0, 0, 0.14), 0px 9px 46px 8px rgba(0, 0, 0, 0.12) !important;
}

.dragicon {
    cursor: grab;
}
</style>