import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'My CGC — CGC ERP, reimagined.';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 64px',
          backgroundColor: '#0B0E16',
          position: 'relative',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Ambient top-left ember glow */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              'radial-gradient(circle at 12% 10%, rgba(240, 138, 56, 0.22) 0%, rgba(240, 138, 56, 0) 48%)',
          }}
        />
        {/* Ambient bottom-right cobalt glow */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              'radial-gradient(circle at 88% 90%, rgba(45, 70, 201, 0.24) 0%, rgba(45, 70, 201, 0) 50%)',
          }}
        />
        {/* Subtle dot-grid texture */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage:
              'radial-gradient(rgba(255, 255, 255, 0.06) 1.5px, transparent 1.5px)',
            backgroundSize: '28px 28px',
          }}
        />

        {/* Top + Hero Block */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
          }}
        >
          {/* Logo Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '14px',
                backgroundColor: '#F4F7FC',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                padding: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 512 512"
                width="44"
                height="44"
              >
                <defs>
                  <linearGradient id="og_ember" x1="10%" y1="5%" x2="90%" y2="95%">
                    <stop offset="0%" stopColor="#FFC57A" />
                    <stop offset="48%" stopColor="#F08A38" />
                    <stop offset="100%" stopColor="#D45B0E" />
                  </linearGradient>
                  <linearGradient id="og_cobalt" x1="10%" y1="0%" x2="90%" y2="100%">
                    <stop offset="0%" stopColor="#84A6FF" />
                    <stop offset="52%" stopColor="#4163F0" />
                    <stop offset="100%" stopColor="#1F32A6" />
                  </linearGradient>
                  <radialGradient id="og_green" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#A7F3D0" />
                    <stop offset="55%" stopColor="#22C55E" />
                    <stop offset="100%" stopColor="#15803D" />
                  </radialGradient>
                </defs>
                <path
                  d="M 152 288 C 152 276 165 269 175 275 L 256 320 L 337 275 C 347 269 360 276 360 288 V 326 C 360 348 345 368 322 378 L 268 400 C 260 403 252 403 244 400 L 190 378 C 167 368 152 348 152 326 Z"
                  fill="url(#og_cobalt)"
                />
                <path
                  d="M 242 120 Q 256 112 270 120 L 402 190 Q 416 198 402 206 L 270 276 Q 256 284 242 276 L 110 206 Q 96 198 110 190 Z"
                  fill="url(#og_ember)"
                />
                <rect
                  x="380"
                  y="210"
                  width="12"
                  height="44"
                  rx="6"
                  fill="#F08A38"
                />
                <circle cx="386" cy="264" r="20" fill="url(#og_green)" />
                <circle cx="380" cy="258" r="5.5" fill="#FFFFFF" opacity="0.9" />
              </svg>
            </div>
            <div
              style={{
                fontSize: '34px',
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: '#FFFFFF',
                display: 'flex',
              }}
            >
              My CGC
            </div>
          </div>

          {/* Headline */}
          <div
            style={{
              marginTop: '34px',
              fontSize: '74px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0px',
            }}
          >
            <span style={{ color: '#FFFFFF' }}>CGC ERP,&nbsp;</span>
            <span style={{ color: '#F08A38' }}>reimagined.</span>
          </div>

          {/* 2-line Description */}
          <div
            style={{
              marginTop: '18px',
              fontSize: '30px',
              lineHeight: 1.38,
              color: '#9CA3B4',
              maxWidth: '580px',
              display: 'flex',
            }}
          >
            A faster and cleaner UI built on top of the CGC ERP Portal.
          </div>
        </div>

        {/* Footer Row */}
        <div
          style={{
            position: 'relative',
            paddingTop: '22px',
            borderTop: '1px solid rgba(255, 255, 255, 0.10)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '23px',
          }}
        >
          <span style={{ color: '#CBD5E1', fontWeight: 600 }}>
            Built for CGC students
          </span>
          <span style={{ color: '#6B7280', fontWeight: 500 }}>
            my-cgc.vercel.app
          </span>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
