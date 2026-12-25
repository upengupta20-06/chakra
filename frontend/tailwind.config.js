/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: '#101B25',
        raised: '#172630',
        card: '#1D303B',
        side: '#F0F5F5',
        ink: '#F2F6F8',
        mute: '#91A4AE',
        soft: '#C4D1D8',
        cyan: '#20D6C5',
        sky: '#39A9E8',
        amber: '#FFB547',
        orange: '#FF8A4C',
        red: '#FF625F',
        green: '#4CCB8E',
        well: 'rgba(9, 17, 24, 0.42)',
        line: 'rgba(160, 190, 204, 0.14)'
      },
      fontFamily: {
        sans: ['Barlow', 'system-ui', 'sans-serif'],
        num: ['"Barlow Semi Condensed"', 'Barlow', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        glass: '0 18px 40px -22px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
        glow: '0 0 0 1px rgba(32, 214, 197, 0.35), 0 0 24px -4px rgba(32, 214, 197, 0.45)'
      },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
        ping2: { '0%': { transform: 'scale(1)', opacity: '0.7' }, '80%,100%': { transform: 'scale(2.6)', opacity: '0' } },
        sweep: { from: { transform: 'translateY(-100%)' }, to: { transform: 'translateY(400%)' } },
        spinSlow: { to: { transform: 'rotate(-360deg)' } }
      },
      animation: {
        rise: 'rise .35s cubic-bezier(.2,.7,.3,1) both',
        ping2: 'ping2 1.8s ease-out infinite',
        sweep: 'sweep 1.6s ease-in-out infinite',
        storm: 'spinSlow 14s linear infinite'
      }
    }
  },
  plugins: []
};
