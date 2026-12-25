/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: '#000911',
        raised: '#0a1826',
        card: '#061421',
        ink: '#F6F1E7',
        soft: '#CBD2DA',
        mute: '#93A0AF',
        gold: '#E9B567',
        glow: '#F6DDA8',
        sky: '#8DB8E8',
        amber: '#F2B65A',
        orange: '#F08C4A',
        red: '#F0604D',
        green: '#6FCF97',
        well: 'rgba(1, 9, 18, 0.45)',
        line: 'rgba(203, 214, 226, 0.11)'
      },
      fontFamily: {
        sans: ['"Figtree Variable"', 'system-ui', 'sans-serif'],
        serif: ['"Source Serif 4 Variable"', 'Georgia', 'serif'],
        num: ['"Source Serif 4 Variable"', 'Georgia', 'serif']
      },
      boxShadow: {
        glass: '0 24px 50px -28px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
        glow: '0 0 0 1px rgba(233, 181, 103, 0.75), 0 0 26px -6px rgba(233, 181, 103, 0.55)'
      },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
        ping2: { '0%': { transform: 'scale(1)', opacity: '0.7' }, '80%,100%': { transform: 'scale(2.6)', opacity: '0' } },
        sweep: { from: { transform: 'translateY(-100%)' }, to: { transform: 'translateY(400%)' } },
        spinSlow: { to: { transform: 'rotate(-360deg)' } }
      },
      animation: {
        rise: 'rise .4s cubic-bezier(.2,.7,.3,1) both',
        ping2: 'ping2 1.8s ease-out infinite',
        sweep: 'sweep 1.6s ease-in-out infinite',
        storm: 'spinSlow 14s linear infinite'
      }
    }
  },
  plugins: []
};
