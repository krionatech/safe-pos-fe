import type { Config } from 'tailwindcss';

// Design tokens copied 1:1 from the approved POS design (green / white, compact cards).
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    // Same breakpoints as the design: <=1100 tablet, <=900 mobile, <=380 small phones.
    screens: { tab: { max: '1100px' }, mob: { max: '900px' }, tiny: { max: '380px' } },
    extend: {
      colors: {
        bg: 'var(--pos-color-f1f6f4)', line: 'var(--pos-color-e1ebe6)', ink: 'var(--pos-color-10231b)', mute: 'var(--pos-color-6a8077)',
        g: 'var(--pos-color-0a8f5d)', g2: 'var(--pos-color-087a50)', gl: 'var(--pos-color-e6f7ef)', gb: 'var(--pos-color-bfe8d5)',
        danger: 'var(--pos-color-e11d2e)', warn: 'var(--pos-color-f59e0b)', info: 'var(--pos-color-3b82f6)'
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"Courier Prime"', 'monospace']
      },
      keyframes: {
        pl: { '50%': { opacity: '.3', transform: 'scale(1.5)' } },
        ticketIn: { from: { transform: 'translateY(-14px)', opacity: '0' } },
        feed: { to: { transform: 'none' } }
      },
      animation: {
        pl: 'pl 1.6s infinite',
        'ticket-in': 'ticketIn .4s',
        feed: 'feed 2s steps(20) forwards'
      }
    }
  },
  plugins: []
};
export default config;
