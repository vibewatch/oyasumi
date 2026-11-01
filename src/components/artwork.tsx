import type { ToolId } from "@/lib/catalog";

export default function Artwork({
  id,
  hero = false,
}: {
  id: ToolId;
  hero?: boolean;
}) {
  const ink = "#292c35";
  return (
    <svg
      viewBox="0 0 400 240"
      fill="none"
      aria-hidden="true"
      className={`tool-art ${hero ? "hero-art" : ""}`}
    >
      <defs>
        <pattern
          id={`dots-${id}-${hero}`}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="0.8" fill={ink} opacity=".22" />
        </pattern>
        <pattern
          id={`lines-${id}-${hero}`}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <path d="M0 0V8" stroke={ink} opacity=".15" />
        </pattern>
      </defs>
      {["komawari", "namegacha", "comicalizer"].includes(id) && (
        <g stroke={ink} strokeWidth="2.5">
          <g transform="translate(125 20) rotate(8 82 100)">
            <rect
              x="4"
              y="6"
              width="155"
              height="202"
              fill={ink}
              opacity=".1"
              stroke="none"
            />
            <rect width="155" height="202" rx="2" fill="#fffdf8" />
            <path
              d="M12 12H143V65H12ZM12 73H65V131H12ZM73 73H143V131H73ZM12 139H143V190H12Z"
              fill={`url(#dots-${id}-${hero})`}
            />
            <path d="M20 171L60 148 105 180 136 148" strokeWidth="1.5" />
            <circle cx="108" cy="99" r="12" fill="#fffdf8" />
            <path d="M95 128Q108 105 122 128" />
            <ellipse cx="39" cy="37" rx="16" ry="15" fill="#fffdf8" />
            <path d="M41 51L48 60 49 48" fill="#fffdf8" />
          </g>
          <g transform="translate(89 24) rotate(-8 80 100)">
            <rect
              x="4"
              y="6"
              width="155"
              height="202"
              fill={ink}
              opacity=".08"
              stroke="none"
            />
            <rect width="155" height="202" rx="2" fill="#fffdf8" />
            <path
              d="M12 12H143V63H12ZM12 71H80V129H12ZM88 71H143V129H88ZM12 137H143V190H12Z"
              fill="#fffdf8"
            />
            <path
              d="M13 40L142 21M13 53L142 34M13 159L142 178"
              strokeWidth=".6"
              opacity=".3"
            />
            <text
              x="116"
              y="36"
              fontSize="16"
              fill={ink}
              stroke="none"
              fontFamily="monospace"
            >
              01
            </text>
            <text
              x="52"
              y="103"
              fontSize="16"
              fill={ink}
              stroke="none"
              fontFamily="monospace"
            >
              03
            </text>
            <text
              x="111"
              y="104"
              fontSize="16"
              fill={ink}
              stroke="none"
              fontFamily="monospace"
            >
              02
            </text>
            <text
              x="70"
              y="168"
              fontSize="16"
              fill={ink}
              stroke="none"
              fontFamily="monospace"
            >
              04
            </text>
          </g>
          <path
            d="M286 61V81M276 71H296M62 164V180M54 172H70"
            strokeWidth="1.5"
          />
        </g>
      )}
      {id === "fukidashi" && (
        <g stroke={ink} strokeWidth="2.5">
          <path
            d="M86 46Q115 18 153 38Q189 20 206 51Q239 49 236 84Q255 112 221 127Q202 150 178 130L162 159 158 135Q121 151 105 126Q71 129 78 100Q54 73 86 46Z"
            fill="#fffdf8"
          />
          <text
            x="107"
            y="91"
            fill={ink}
            stroke="none"
            fontSize="26"
            fontFamily="serif"
          >
            你好！
          </text>
          <path
            d="M260 106L277 119 298 106 301 126 326 130 313 151 331 171 305 180 303 202 280 191 260 208 253 183 230 179 242 158 228 141 251 134Z"
            fill="#fffdf8"
          />
          <text
            x="257"
            y="168"
            fill={ink}
            stroke="none"
            fontSize="24"
            fontWeight="900"
          >
            !?
          </text>
        </g>
      )}
      {id === "koukasen" && (
        <g stroke={ink}>
          {Array.from({ length: 60 }, (_, i) => {
            const a = (i * Math.PI) / 30;
            return (
              <path
                key={i}
                d={`M${(200 + Math.cos(a) * (65 + (i % 4) * 8)).toFixed(2)} ${(120 + Math.sin(a) * 55).toFixed(2)}L${(200 + Math.cos(a) * 260).toFixed(2)} ${(120 + Math.sin(a) * 200).toFixed(2)}`}
                strokeWidth={i % 3 ? 1 : 3}
              />
            );
          })}
          <ellipse
            cx="200"
            cy="120"
            rx="66"
            ry="52"
            fill={`url(#dots-${id}-${hero})`}
          />
        </g>
      )}
      {id === "giongo" && (
        <g transform="rotate(-12 200 120)">
          <text
            x="54"
            y="160"
            fill="#fffdf8"
            stroke={ink}
            strokeWidth="9"
            strokeLinejoin="round"
            fontSize="106"
            fontWeight="1000"
            fontStyle="italic"
            fontFamily="Impact, sans-serif"
          >
            咚！
          </text>
          <text
            x="54"
            y="160"
            fill={ink}
            stroke="#fffdf8"
            strokeWidth="1"
            fontSize="106"
            fontWeight="1000"
            fontStyle="italic"
            fontFamily="Impact, sans-serif"
          >
            咚！
          </text>
          <path
            d="M64 59L51 37M321 164L340 182M334 119L358 117"
            stroke={ink}
            strokeWidth="3"
          />
        </g>
      )}
      {["haikeigacha", "comicmodeler", "worldgacha", "rokehan"].includes(
        id,
      ) && (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M58 159L205 78 344 153 199 226Z" fill="#fffdf8" />
          <path d="M58 159V63L205 12V78M205 12L344 76V153" fill="#fffdf8" />
          <path
            d="M58 63L205 12 344 76 199 133Z"
            fill={`url(#dots-${id}-${hero})`}
            opacity=".3"
          />
          {Array.from({ length: 6 }, (_, i) => {
            const x = 113 + (i % 3) * 48 - Math.floor(i / 3) * 22;
            const y = 114 + Math.floor(i / 3) * 38 + (i % 3) * 13;
            const h = ["worldgacha", "rokehan"].includes(id)
              ? 35 + ((i * 13) % 46)
              : 13;
            return (
              <g key={i}>
                <path d={`M${x} ${y}l27 -14 30 14 -27 15Z`} fill="#fffdf8" />
                <path
                  d={`M${x} ${y}v${h}l30 15V${y + 15}M${x + 30} ${y + 15}l27 -15v${h}l-27 15`}
                  fill={`url(#lines-${id}-${hero})`}
                />
                <path d={`M${x + 3} ${y + h + 1}v8M${x + 52} ${y + h + 1}v8`} />
              </g>
            );
          })}
          <path
            d="M72 77L113 61V102L72 120ZM122 58L164 42V83L122 100Z"
            fill="#e1e9ed"
          />
          <path d="M92 70V111M144 50V91" />
        </g>
      )}
      {id === "posegacha" && (
        <g
          stroke={ink}
          strokeWidth="2.5"
          strokeLinecap="round"
          transform="translate(200 118) rotate(-13)"
        >
          <ellipse cy="-63" rx="18" ry="22" fill="#fffdf8" />
          <path d="M-21 -31Q0 -46 21 -31L13 19H-13Z" fill="#fffdf8" />
          <path
            d="M-22 -29L-55 -4 -42 29M22 -29L51 -58 70 -42M-12 21L-39 52 -22 89M12 21L42 42 73 37"
            strokeWidth="13"
            stroke="#fffdf8"
          />
          <path d="M-22 -29L-55 -4 -42 29M22 -29L51 -58 70 -42M-12 21L-39 52 -22 89M12 21L42 42 73 37" />
          <circle cx="-55" cy="-4" r="5" fill="#fffdf8" />
          <circle cx="51" cy="-58" r="5" fill="#fffdf8" />
          <circle cx="-39" cy="52" r="6" fill="#fffdf8" />
          <circle cx="42" cy="42" r="6" fill="#fffdf8" />
          <path d="M-13 104H75" opacity=".3" />
        </g>
      )}
      {id === "yurashie" && (
        <g stroke={ink} strokeWidth="2.5">
          <ellipse
            cx="202"
            cy="203"
            rx="83"
            ry="11"
            fill={ink}
            opacity=".08"
            stroke="none"
          />
          <path
            d="M120 163Q120 129 160 109Q192 90 200 49Q215 90 244 104Q291 131 283 166Q277 201 201 200Q126 203 120 163Z"
            fill="#c4b5e5"
          />
          <ellipse cx="174" cy="151" rx="5" ry="9" fill={ink} />
          <ellipse cx="223" cy="151" rx="5" ry="9" fill={ink} />
          <path d="M190 166Q199 177 209 165M145 77Q129 92 135 111M126 65Q108 90 114 108M275 88Q290 101 283 117M290 76Q311 94 303 116" />
          <path
            d="M90 140L93 151 105 155 94 160 91 172 86 160 75 157 86 152ZM307 44L311 58 325 63 311 68 307 82 301 68 287 63 301 58Z"
            fill="#fffdf8"
          />
        </g>
      )}
      {id === "md-viewer" && (
        <g stroke={ink} strokeWidth="2">
          <rect x="85" y="32" width="231" height="177" rx="6" fill="#fffdf8" />
          <path d="M85 62H316M151 62V209" />
          <circle cx="99" cy="47" r="3" fill={ink} />
          <circle cx="110" cy="47" r="3" />
          <circle cx="121" cy="47" r="3" />
          <path
            d="M101 85H133M101 98H126M101 111H129M171 111H291M171 125H282M171 139H270M171 175H289M171 189H259"
            opacity=".4"
          />
          <text
            x="169"
            y="95"
            fontSize="22"
            fill={ink}
            stroke="none"
            fontWeight="800"
          >
            # 你好，世界
          </text>
          <rect
            x="169"
            y="151"
            width="126"
            height="13"
            fill={`url(#dots-${id}-${hero})`}
            stroke="none"
          />
        </g>
      )}
      {id === "pdf-editor" && (
        <g stroke={ink} strokeWidth="2">
          <g transform="rotate(-10 200 120)">
            <rect x="113" y="33" width="142" height="184" fill="#fffdf8" />
            <path
              d="M134 82H231M134 96H219M134 110H231M134 124H201"
              opacity=".4"
            />
          </g>
          <g transform="rotate(9 200 120)">
            <path d="M156 23H259L286 51V201H156Z" fill="#fffdf8" />
            <path d="M259 23V51H286M176 86H264M176 100H252M176 114H264M176 160H254M176 174H236" />
            <rect
              x="176"
              y="128"
              width="88"
              height="20"
              fill={`url(#dots-${id}-${hero})`}
            />
          </g>
          <circle cx="128" cy="169" r="25" fill="#d2e7d8" />
          <path d="M117 169L125 177 140 161" strokeWidth="3" />
        </g>
      )}
      {id === "thumbgacha" && (
        <g stroke={ink} strokeWidth="2">
          <g transform="rotate(-5 200 120)">
            <rect
              x="66"
              y="48"
              width="268"
              height="150"
              rx="3"
              fill="#fffdf8"
            />
            <path
              d="M66 159L140 88 196 148 246 100 334 171V198H66Z"
              fill="#c1d9e3"
            />
            <circle cx="282" cy="85" r="17" fill="#f3d37e" stroke="none" />
            <path d="M85 155L308 123V161L85 191Z" fill={ink} />
            <text
              x="99"
              y="151"
              fontSize="38"
              fontWeight="900"
              fill="#fffdf8"
              stroke="#fffdf8"
              strokeWidth=".5"
              transform="rotate(-8 200 150)"
            >
              放大灵感
            </text>
          </g>
          <path d="M342 52L355 39M347 65L367 62M74 210L62 221" />
        </g>
      )}
    </svg>
  );
}
