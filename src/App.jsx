import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

const ROUND_SECONDS = 45;

const DEV_BANTER = [
  '💬 "Ojo con ese Bug, parece un DELETE sin WHERE..."',
  '💬 "¿Y si hacemos deploy en viernes? ¡Mejor aplasta ese nodo!"',
  '💬 "El café está frío, pero tus reflejos tienen que estar calientes."',
  '💬 "Error 418: Soy una tetera, pero al menos no un Bug."',
  '💬 "¡Cuidado! Los Bugs aparecen más rápido cuando te confías."',
  '💬 "Prometo que este commit sí funciona a la primera."',
];

const COMBO_JOKES = [
  '🔥 ¡Racha encendida! Ni GitHub Copilot te sigue el ritmo.',
  '⚡ ¡Modo senior activado! Zero warnings en consola.',
  '🚀 ¡Increíble! La base de datos te está pidiendo aumento.',
];

const BUG_JOKES = [
  '😂 Clásico: "En mi máquina local sí funcionaba perfecto".',
  '😂 Alguien olvidó el rollback y la tabla se puso rebelde.',
  '😂 Bueno, al menos no fue en producción un viernes a las 11 PM.',
];

function TargetGlyph({ kind }) {
  if (kind === 'gold') {
    return (
      <>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor" />
        </svg>
        <span className="target-tag">2X TURBO</span>
      </>
    );
  }

  if (kind === 'bug') {
    return (
      <>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <rect x="7" y="6" width="10" height="13" rx="5" fill="rgba(239,68,68,0.28)" />
          <path d="M12 6V3M9 3h6M7 10H3M17 10h4M7 14H3M17 14h4M8 18l-3 3M16 18l3 3" strokeLinecap="round" />
        </svg>
        <span className="target-tag">BUG</span>
      </>
    );
  }

  return (
    <>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" fill="currentColor" />
      </svg>
      <span className="target-tag">NODE</span>
    </>
  );
}

export default function App() {
  const [screen, setScreen] = useState('start');
  const [playerName, setPlayerName] = useState('');
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [combo, setCombo] = useState(0);
  const [wave, setWave] = useState(1);
  const [banter, setBanter] = useState(DEV_BANTER[0]);
  const [endJoke, setEndJoke] = useState('');
  const [x2Active, setX2Active] = useState(false);
  const [corePulse, setCorePulse] = useState(false);
  const [endReason, setEndReason] = useState('time_up');
  const [rankInfo, setRankInfo] = useState({ player_rank: null, total_players: null });
  const [top3, setTop3] = useState([]);
  const [recentEvents, setRecentEvents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [glitch, setGlitch] = useState(false);

  const [items, setItems] = useState([]);
  const [popups, setPopups] = useState([]);
  const [rings, setRings] = useState([]);

  const statsRef = useRef({
    running: false,
    score: 0,
    boltsSliced: 0,
    goldenSliced: 0,
    combo: 0,
    maxCombo: 0,
    x2Until: 0,
    finished: false,
    startTime: 0,
  });

  const areaRef = useRef(null);

  const fetchLeaderboardAndEvents = async () => {
    const { data: scoresData } = await supabase
      .from('game_scores')
      .select('id, player_name, score, end_reason, created_at')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(3);

    if (scoresData) setTop3(scoresData);

    const { data: eventsData } = await supabase
      .from('live_events')
      .select('id, message, created_at')
      .order('created_at', { ascending: false })
      .limit(4);

    if (eventsData) setRecentEvents(eventsData);
  };

  useEffect(() => {
    fetchLeaderboardAndEvents();

    const channel = supabase
      .channel('db-rush-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'game_scores' },
        () => fetchLeaderboardAndEvents()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'live_events' },
        () => fetchLeaderboardAndEvents()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const playTone = (type) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'bolt') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(580, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1060, ctx.currentTime + 0.07);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === 'gold') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1550, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.16, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.17);
        osc.start();
        osc.stop(ctx.currentTime + 0.17);
      } else if (type === 'bug') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(55, ctx.currentTime + 0.35);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.36);
        osc.start();
        osc.stop(ctx.currentTime + 0.36);
      }
    } catch {
      // Ignorar bloqueo de audio
    }
  };

  const triggerCorePulse = () => {
    setCorePulse(true);
    setTimeout(() => setCorePulse(false), 180);
  };

  const addEffect = (x, y, text, color) => {
    const id = `${Date.now()}-${Math.random()}`;
    setPopups((prev) => [...prev.slice(-14), { id, x, y, text, color }]);
    setRings((prev) => [...prev.slice(-14), { id, x, y, color }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
      setRings((prev) => prev.filter((r) => r.id !== id));
    }, 580);
  };

  const finishGame = async (reason) => {
    const st = statsRef.current;
    if (!st.running || st.finished) return;
    st.running = false;
    st.finished = true;

    setEndReason(reason);
    setX2Active(false);
    setItems([]);

    if (reason === 'bug_hit') {
      setGlitch(true);
      playTone('bug');
      setEndJoke(BUG_JOKES[Math.floor(Math.random() * BUG_JOKES.length)]);
      setTimeout(() => setGlitch(false), 600);
    } else {
      setEndJoke(
        st.score >= 160
          ? '🏆 ¡Nivel leyenda! Hasta el DBA te aplaude de pie.'
          : '😅 Sobreviviste al caos. ¿Te animas a romper el récord?'
      );
    }

    const cleanName = (playerName || '').trim() || `Guardian_${Math.floor(100 + Math.random() * 900)}`;
    const finalScore = st.score;

    setSaving(true);
    setScreen('gameover');

    const { data: inserted } = await supabase
      .from('game_scores')
      .insert({
        player_name: cleanName,
        score: finalScore,
        bolts_sliced: st.boltsSliced,
        golden_bolts_sliced: st.goldenSliced,
        max_combo: st.maxCombo,
        end_reason: reason,
      })
      .select('id, score, created_at')
      .single();

    if (reason === 'bug_hit') {
      await supabase.from('live_events').insert({
        player_name: cleanName,
        event_type: 'db_corrupted',
        message: `💥 ${cleanName} corrompió la DB con ${finalScore} pts`,
      });
    } else if (finalScore >= 120) {
      await supabase.from('live_events').insert({
        player_name: cleanName,
        event_type: 'new_high_score',
        message: `⚡ ${cleanName} defendió la DB con ${finalScore} pts`,
      });
    }

    if (inserted) {
      const { data: rankRows } = await supabase.rpc('get_player_rank', {
        target_score: inserted.score,
        target_created_at: inserted.created_at,
      });
      if (rankRows && rankRows[0]) {
        setRankInfo(rankRows[0]);
      }
    }

    await fetchLeaderboardAndEvents();
    setSaving(false);
  };

  const startGame = () => {
    const nameToUse = (playerName || '').trim() || `Guardian_${Math.floor(100 + Math.random() * 900)}`;
    setPlayerName(nameToUse);
    setScore(0);
    setCombo(0);
    setWave(1);
    setBanter(DEV_BANTER[0]);
    setTimeLeft(ROUND_SECONDS);
    setX2Active(false);
    setItems([]);
    setPopups([]);
    setRings([]);
    setRankInfo({ player_rank: null, total_players: null });

    statsRef.current = {
      running: true,
      score: 0,
      boltsSliced: 0,
      goldenSliced: 0,
      combo: 0,
      maxCombo: 0,
      x2Until: 0,
      finished: false,
      startTime: Date.now(),
    };

    setScreen('playing');
  };

  // Temporizador + escalada de oleadas (dificultad progresiva)
  useEffect(() => {
    if (screen !== 'playing') return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        const elapsed = ROUND_SECONDS - prev;
        if (elapsed >= 30) setWave(3);
        else if (elapsed >= 15) setWave(2);
        else setWave(1);

        if (elapsed > 0 && elapsed % 6 === 0) {
          setBanter(DEV_BANTER[Math.floor(Math.random() * DEV_BANTER.length)]);
        }

        if (prev <= 1) {
          clearInterval(interval);
          finishGame('time_up');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [screen]);

  // Generación dinámica con dificultad creciente
  useEffect(() => {
    if (screen !== 'playing') return;

    let spawnTimeout;
    let cancelled = false;

    const scheduleSpawn = () => {
      const st = statsRef.current;
      if (cancelled || !st.running || st.finished) return;

      const elapsedSec = (Date.now() - st.startTime) / 1000;
      const difficultyRatio = Math.min(1, elapsedSec / ROUND_SECONDS);

      // Cada vez aparecen más rápido y duran menos tiempo
      const nextSpawnMs = Math.max(290, Math.round(580 - difficultyRatio * 270));
      const lifetimeMs = Math.max(1150, Math.round(2050 - difficultyRatio * 850));
      const bugChance = 0.24 + difficultyRatio * 0.16; // sube hasta 40% al final
      const driftSpeed = 0.45 + difficultyRatio * 1.15;

      const area = areaRef.current;
      const width = area ? area.clientWidth : window.innerWidth;
      const height = area ? area.clientHeight : window.innerHeight - 67;

      const roll = Math.random();
      let kind = 'bolt';
      if (roll < bugChance) kind = 'bug';
      else if (roll < bugChance + 0.14) kind = 'gold';

      const pad = 62;
      const x = pad + Math.random() * Math.max(120, width - pad * 2);
      const y = pad + Math.random() * Math.max(120, height - pad * 2);
      const driftX = (Math.random() - 0.5) * 2 * driftSpeed;
      const driftY = (Math.random() - 0.5) * 2 * driftSpeed;
      const id = `${Date.now()}-${Math.random()}`;
      const expiresAt = Date.now() + lifetimeMs;

      setItems((prev) => [...prev.slice(-16), { id, kind, x, y, driftX, driftY, expiresAt }]);

      spawnTimeout = setTimeout(scheduleSpawn, nextSpawnMs);
    };

    scheduleSpawn();

    const tickTimer = setInterval(() => {
      const st = statsRef.current;
      if (!st.running || st.finished) return;

      const nowPerf = performance.now();
      if (st.x2Until > 0 && nowPerf >= st.x2Until) {
        st.x2Until = 0;
        setX2Active(false);
      }

      const area = areaRef.current;
      const width = area ? area.clientWidth : window.innerWidth;
      const height = area ? area.clientHeight : window.innerHeight - 67;
      const nowMs = Date.now();

      setItems((prev) =>
        prev
          .filter((it) => it.expiresAt > nowMs)
          .map((it) => {
            let nx = it.x + it.driftX;
            let ny = it.y + it.driftY;
            let dvx = it.driftX;
            let dvy = it.driftY;
            if (nx < 44 || nx > width - 44) dvx *= -1;
            if (ny < 44 || ny > height - 44) dvy *= -1;
            return {
              ...it,
              x: Math.min(width - 44, Math.max(44, nx)),
              y: Math.min(height - 44, Math.max(44, ny)),
              driftX: dvx,
              driftY: dvy,
            };
          })
      );
    }, 24);

    return () => {
      cancelled = true;
      clearTimeout(spawnTimeout);
      clearInterval(tickTimer);
    };
  }, [screen]);

  const handleHitItem = (e, item) => {
    e.stopPropagation();
    const st = statsRef.current;
    if (!st.running || st.finished) return;

    if (item.kind === 'bug') {
      addEffect(item.x, item.y, 'DB CORRUPTED!', '#f87171');
      finishGame('bug_hit');
      return;
    }

    setItems((prev) => prev.filter((i) => i.id !== item.id));
    triggerCorePulse();

    const now = performance.now();
    const multiplier = now < st.x2Until ? 2 : 1;

    st.combo += 1;
    if (st.combo > st.maxCombo) st.maxCombo = st.combo;
    setCombo(st.combo);

    if (st.combo > 0 && st.combo % 6 === 0) {
      setBanter(COMBO_JOKES[Math.floor(Math.random() * COMBO_JOKES.length)]);
    }

    const bonusCombo = st.combo > 0 && st.combo % 5 === 0 ? 15 : 0;

    if (item.kind === 'gold') {
      st.goldenSliced += 1;
      st.x2Until = now + 5000;
      setX2Active(true);
      const gained = (25 + bonusCombo) * multiplier;
      st.score += gained;
      playTone('gold');
      addEffect(item.x, item.y, `+${gained} • 2X`, '#fde047');
    } else {
      st.boltsSliced += 1;
      const gained = (10 + bonusCombo) * multiplier;
      st.score += gained;
      playTone('bolt');
      addEffect(item.x, item.y, `+${gained}`, '#6ee7b7');
    }

    setScore(st.score);
  };

  const activeName = (playerName || '').trim() || 'Guardián';
  const waveLabel =
    wave === 3 ? 'OLEADA 3 • MODO CAOS' : wave === 2 ? 'OLEADA 2 • TRÁFICO ALTO' : 'OLEADA 1 • CALENTAMIENTO';

  return (
    <div className={`app-shell ${glitch ? 'glitch' : ''} ${x2Active ? 'x2-mode' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="#3ecf8e" />
            </svg>
          </div>
          <div>
            <h1>DB Rush</h1>
            <p>Guardián de la Base de Datos</p>
          </div>
        </div>

        {screen === 'playing' && (
          <div className="hud">
            <span className={`wave-pill ${wave === 3 ? 'chaos' : ''}`}>{waveLabel}</span>
            {x2Active && <span className="badge-x2">2X OVERDRIVE</span>}
            <span className="hud-timer">{timeLeft}s</span>
            <span className="score-text">{score} pts</span>
          </div>
        )}
      </header>

      {screen === 'start' && (
        <main className="center-container">
          <div className="hero">
            <span className="pill">Supabase Builder Day • Manta</span>
            <h2>
              Salva el Núcleo de la <span>Base de Datos</span>
            </h2>
            <p>
              Aplasta los nodos de energía antes de que desaparezcan o la oleada se vuelva un caos, activa el{' '}
              <strong style={{ color: '#fde047' }}>2X Turbo</strong> y no toques ni un{' '}
              <strong style={{ color: '#f87171' }}>BUG</strong>.
            </p>
          </div>

          <div className="story-banner">
            <strong>La historia:</strong> El servidor está bajo presión y los bugs salen más rápido cada segundo. Toca preciso y rápido para mantener vivo el núcleo y reírte con los logs en vivo.
          </div>

          <div className="legend-strip">
            <div className="legend-item">
              <span className="legend-dot green" />
              <div>
                <strong>Nodo DB</strong>
                <div style={{ color: '#94a3b8' }}>+10 pts • +racha</div>
              </div>
            </div>
            <div className="legend-item">
              <span className="legend-dot gold" />
              <div>
                <strong>2X Turbo</strong>
                <div style={{ color: '#94a3b8' }}>+25 pts • x2 por 5s</div>
              </div>
            </div>
            <div className="legend-item">
              <span className="legend-dot red" />
              <div>
                <strong>Bug Crítico</strong>
                <div style={{ color: '#94a3b8' }}>Corrompe la DB al tocarlo</div>
              </div>
            </div>
          </div>

          <div className="card">
            <label className="label">Tu apodo de guardián</label>
            <div className="input-row">
              <input
                type="text"
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Ej. DevManta, Bri..."
                className="input-name"
              />
              <button onClick={startGame} className="btn-primary">
                Iniciar Defensa
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span>TOP 3 EN TIEMPO REAL</span>
              <span className="realtime-dot">● En vivo</span>
            </div>
            {top3.length === 0 ? (
              <p style={{ fontSize: '13px', color: '#94a3b8' }}>Aún no hay puntajes. ¡Sé el primero!</p>
            ) : (
              <div className="rank-list">
                {top3.map((row, idx) => (
                  <div key={row.id} className="rank-row">
                    <span>
                      <strong>#{idx + 1}</strong> {row.player_name}
                    </span>
                    <span className="rank-score">{row.score} pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      )}

      {screen === 'playing' && (
        <div ref={areaRef} className="game-area" style={{ height: 'calc(100vh - 67px)', overflow: 'hidden' }}>
          <div className="db-core-center">
            <div className={`core-ring ${corePulse ? 'pulse-boost' : ''} ${x2Active ? 'x2-ring' : ''}`}>
              <div className="core-inner">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                  <ellipse cx="12" cy="6" rx="7" ry="3" stroke={x2Active ? '#fde047' : '#3ecf8e'} strokeWidth="2" />
                  <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6" stroke={x2Active ? '#fde047' : '#3ecf8e'} strokeWidth="2" />
                  <path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" stroke={x2Active ? '#fde047' : '#3ecf8e'} strokeWidth="2" />
                </svg>
              </div>
            </div>
            <span className="core-caption">
              {x2Active ? 'Núcleo en 2X Turbo' : 'Núcleo DB Activo'}
            </span>
          </div>

          {combo > 1 && <div className="combo-pill">RACHA x{combo}</div>}

          {items.map((item) => {
            const kindClass =
              item.kind === 'bug'
                ? 'node-bug'
                : item.kind === 'gold'
                  ? 'node-gold'
                  : 'node-green';

            return (
              <button
                key={item.id}
                type="button"
                className={`db-target ${kindClass}`}
                onPointerDown={(e) => handleHitItem(e, item)}
                style={{
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                }}
              >
                <TargetGlyph kind={item.kind} />
              </button>
            );
          })}

          {rings.map((r) => (
            <div
              key={r.id}
              className="burst-ring"
              style={{
                left: `${r.x}px`,
                top: `${r.y}px`,
                color: r.color,
              }}
            />
          ))}

          {popups.map((p) => (
            <div
              key={p.id}
              className="float-feedback"
              style={{
                left: `${p.x}px`,
                top: `${p.y}px`,
                color: p.color,
              }}
            >
              {p.text}
            </div>
          ))}

          <div className="banter-ticker">{banter}</div>
        </div>
      )}

      {screen === 'gameover' && (
        <main className="center-container">
          <div className="card" style={{ textAlign: 'center' }}>
            {endReason === 'bug_hit' ? (
              <span className="pill pill-danger">BASE DE DATOS CORROMPIDA</span>
            ) : (
              <span className="pill">NÚCLEO DEFENDIDO</span>
            )}

            <div className="final-score">{score} pts</div>

            <p className="story-outcome">
              {endReason === 'bug_hit'
                ? `Un Bug crítico se infiltró y corrompió la base de datos de ${activeName}, pero tu puntaje quedó guardado.`
                : `${activeName} resistió las oleadas y mantuvo estable el núcleo de la base de datos.`}
            </p>

            {endJoke && <div className="joke-box">{endJoke}</div>}

            <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '10px' }}>
              {saving
                ? 'Sincronizando resultado con Supabase...'
                : rankInfo.player_rank
                  ? `Puesto actual: #${rankInfo.player_rank} de ${rankInfo.total_players} partidas.`
                  : 'Resultado sincronizado.'}
            </p>

            <div className="actions-center">
              <button onClick={startGame} className="btn-primary">
                Volver a intentar
              </button>
              <button onClick={() => setScreen('start')} className="btn-secondary">
                Cambiar apodo
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span>TOP 3 EN TIEMPO REAL</span>
              <span className="realtime-dot">● En vivo</span>
            </div>
            <div className="rank-list">
              {top3.map((row, idx) => (
                <div key={row.id} className="rank-row">
                  <span>
                    <strong>#{idx + 1}</strong> {row.player_name}
                  </span>
                  <span className="rank-score">{row.score} pts</span>
                </div>
              ))}
            </div>
          </div>

          {recentEvents.length > 0 && (
            <div className="card">
              <span className="label">Bitácora de la DB en vivo</span>
              {recentEvents.map((ev) => (
                <p key={ev.id} style={{ fontSize: '12px', color: '#cbd5e1', marginBottom: '4px' }}>
                  {ev.message}
                </p>
              ))}
            </div>
          )}
        </main>
      )}
    </div>
  );
}