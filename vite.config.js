import { defineConfig } from 'vite';
import { bookingApiPlugin } from './booking-server.js';

export default defineConfig({
  plugins: [bookingApiPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        diagnosis: 'ai-diagnosis.html',
        products: 'products.html',
        contact: 'contact.html',
        booking: 'booking.html',
      },
    },
  },
});
