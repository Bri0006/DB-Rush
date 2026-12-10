import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

const ROUND_SECONDS = 45;

export default function App() {
  const [screen, setScreen] = useState('start');
  const [playerName, setPlayerName] = useState('');
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [combo, setCombo] = useState(0);
  const [x2Active, setX2Active] = useState(false);
  const [endReason, setEndReason] = useState('time_up');
  const [rankInfo, setRankInfo] = useState({ player_rank: null, total_players: null });
  const [top3, setTop3] = useState([]);
  const [recentEvents, setRecentEvents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [glitch, setGlitch] = useState(false);

  // Íconos en pantalla para aplastar con clic/tap
  const [items, setItems] = useState([]);
  const [popups, setPopups] = useState([]);

  const statsRef = useRef({
    running: false,
    score: 0,
    boltsSliced: 0,
    goldenSliced: 0,
    combo: 0,
    maxCombo: 0,
    x2Until: 0,
    finished: false,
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

  const addPopup = (x, y, text, color) => {
    const id = `${Date.now()}-${Math.random()}`;
    setPopups((prev) => [...prev.slice(-14), { id, x, y, text, color }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 550);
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
      setTimeout(() => setGlitch(false), 600);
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
    setTimeLeft(ROUND_SECONDS);
    setX2Active(false);
    setItems([]);
    setPopups([]);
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
    };

    setScreen('playing');
  };

  // Temporizador de la ronda
  useEffect(() => {
    if (screen !== 'playing') return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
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

  // Generación y movimiento de íconos (rayos y bugs)
  useEffect(() => {
    if (screen !== 'playing') return;

    const spawnTimer = setInterval(() => {
      const st = statsRef.current;
      if (!st.running || st.finished) return;

      const area = areaRef.current;
      const width = area ? area.clientWidth : window.innerWidth;
      const height = area ? area.clientHeight : window.innerHeight - 67;

      const roll = Math.random();
      let kind = 'bolt';
      if (roll < 0.24) kind = 'bug';
      else if (roll < 0.38) kind = 'gold';

      const id = `${Date.now()}-${Math.random()}`;
      const x = 60 + Math.random() * Math.max(120, width - 120);
      const y = height + 30;
      const vx = (width / 2 - x) * 0.002 + (Math.random() - 0.5) * 1.8;
      const vy = -(Math.sqrt(height) * (0.48 + Math.random() * 0.12)) * (kind === 'gold' ? 1.1 : 1);

      setItems((prev) => [
        ...prev.slice(-22),
        {
          id,
          kind,
          x,
          y,
          vx,
          vy,
          hit: false,
        },
      ]);
    }, 680);

    const physicsTimer = setInterval(() => {
      const st = statsRef.current;
      if (!st.running || st.finished) return;

      const now = performance.now();
      if (st.x2Until > 0 && now >= st.x2Until) {
        st.x2Until = 0;
        setX2Active(false);
      }

      const area = areaRef.current;
      const height = area ? area.clientHeight : window.innerHeight - 67;
      const gravity = 0.22;

      setItems((prev) =>
        prev
          .map((it) => ({
            ...it,
            x: it.x + it.vx,
            y: it.y + it.vy,
            vy: it.vy + gravity,
          }))
          .filter((it) => it.y < height + 80 && !it.hit)
      );
    }, 16);

    return () => {
      clearInterval(spawnTimer);
      clearInterval(physicsTimer);
    };
  }, [screen]);

  // Al aplastar / hacer clic directamente sobre un ícono
  const handleHitItem = (e, item) => {
    e.stopPropagation();
    const st = statsRef.current;
    if (!st.running || st.finished || item.hit) return;

    if (item.kind === 'bug') {
      addPopup(item.x, item.y, '💥 BUG!', '#f87171');
      finishGame('bug_hit');
      return;
    }

    setItems((prev) => prev.filter((i) => i.id !== item.id));

    const now = performance.now();
    const multiplier = now < st.x2Until ? 2 : 1;

    st.combo += 1;
    if (st.combo > st.maxCombo) st.maxCombo = st.combo;
    setCombo(st.combo);

    const bonusCombo = st.combo > 0 && st.combo % 5 === 0 ? 15 : 0;

    if (item.kind === 'gold') {
      st.goldenSliced += 1;
      st.x2Until = now + 5000;
      setX2Active(true);
      const gained = (25 + bonusCombo) * multiplier;
      st.score += gained;
      playTone('gold');
      addPopup(item.x, item.y, `+${gained} ⚡x2`, '#fde047');
    } else {
      st.boltsSliced += 1;
      const gained = (10 + bonusCombo) * multiplier;
      st.score += gained;
      playTone('bolt');
      addPopup(item.x, item.y, `+${gained}`, '#3ecf8e');
    }

    setScore(st.score);
  };

  return (
    <div className={`app-shell ${glitch ? 'glitch' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">⚡</div>
          <div>
            <h1>DB Rush</h1>
            <p>Guardián de la Base de Datos</p>
          </div>
        </div>

        {screen === 'playing' && (
          <div className="hud">
            {x2Active && <span className="badge-x2">⚡ x2 ACTIVO</span>}
            <span>⏱️ {timeLeft}s</span>
            <span className="score-text">{score} pts</span>
          </div>
        )}
      </header>

      {screen === 'start' && (
        <main className="center-container">
          <div className="hero">
            <span className="pill">Supabase Builder Day • Manta</span>
            <h2>
              Defiende la <span>Base de Datos</span>
            </h2>
            <p>
              Haz clic o toca rápido los <strong>rayos verdes</strong> (+10 pts), aplasta el{' '}
              <strong style={{ color: '#fde047' }}>Rayo Dorado (x2)</strong> y no toques los{' '}
              <strong style={{ color: '#f87171' }}>BUGS</strong> o corromperás la DB.
            </p>
          </div>

          <div className="card">
            <label className="label">Tu apodo para el ranking en vivo</label>
            <div className="input-row">
              <input
                type="text"
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Ej. DevManta, Bri⚡..."
                className="input-name"
              />
              <button onClick={startGame} className="btn-primary">
                ¡Empezar Rush!
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span>🏆 TOP 3 EN TIEMPO REAL</span>
              <span className="realtime-dot">● Realtime</span>
            </div>
            {top3.length === 0 ? (
              <p style={{ fontSize: '13px', color: '#94a3b8' }}>Aún no hay puntajes. ¡Sé el primero!</p>
            ) : (
              <div className="rank-list">
                {top3.map((row, idx) => (
                  <div key={row.id} className="rank-row">
                    <span>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} <strong>{row.player_name}</strong>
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
          {combo > 1 && <div className="combo-pill">🔥 Racha x{combo}</div>}

          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onPointerDown={(e) => handleHitItem(e, item)}
              style={{
                position: 'absolute',
                left: `${item.x}px`,
                top: `${item.y}px`,
                transform: 'translate(-50%, -50%)',
                width: '64px',
                height: '64px',
                borderRadius: '999px',
                border:
                  item.kind === 'bug'
                    ? '2px solid rgba(248, 113, 113, 0.7)'
                    : item.kind === 'gold'
                      ? '2px solid rgba(253, 224, 71, 0.85)'
                      : '2px solid rgba(62, 207, 142, 0.65)',
                background:
                  item.kind === 'bug'
                    ? 'rgba(239, 68, 68, 0.22)'
                    : item.kind === 'gold'
                      ? 'rgba(250, 204, 21, 0.24)'
                      : 'rgba(62, 207, 142, 0.16)',
                boxShadow:
                  item.kind === 'bug'
                    ? '0 0 18px rgba(239, 68, 68, 0.45)'
                    : item.kind === 'gold'
                      ? '0 0 24px rgba(250, 204, 21, 0.55)'
                      : '0 0 18px rgba(62, 207, 142, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: item.kind === 'bug' ? '26px' : '30px',
                cursor: 'pointer',
                touchAction: 'manipulation',
              }}
            >
              {item.kind === 'bug' ? '🐛' : item.kind === 'gold' ? '💛' : '⚡'}
            </button>
          ))}

          {popups.map((p) => (
            <div
              key={p.id}
              style={{
                position: 'absolute',
                left: `${p.x}px`,
                top: `${p.y}px`,
                transform: 'translate(-50%, -50%)',
                color: p.color,
                fontWeight: 900,
                fontSize: '16px',
                pointerEvents: 'none',
                textShadow: '0 2px 10px rgba(0,0,0,0.8)',
              }}
            >
              {p.text}
            </div>
          ))}
        </div>
      )}

      {screen === 'gameover' && (
        <main className="center-container">
          <div className="card" style={{ textAlign: 'center' }}>
            {endReason === 'bug_hit' ? (
              <span className="pill pill-danger">🚨 BASE DE DATOS CORROMPIDA POR UN BUG</span>
            ) : (
              <span className="pill">⚡ RONDA COMPLETADA</span>
            )}

            <div className="final-score">{score} pts</div>
            <p style={{ fontSize: '14px', color: '#cbd5e1' }}>
              {saving
                ? 'Guardando puntaje en Supabase...'
                : rankInfo.player_rank
                  ? `Quedaste en el puesto #${rankInfo.player_rank} de ${rankInfo.total_players} partidas registradas.`
                  : 'Puntaje registrado.'}
            </p>

            <div className="actions-center">
              <button onClick={startGame} className="btn-primary">
                🔄 Volver a intentar
              </button>
              <button onClick={() => setScreen('start')} className="btn-secondary">
                Cambiar apodo
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span>🏆 TOP 3 EN TIEMPO REAL</span>
              <span className="realtime-dot">● Realtime</span>
            </div>
            <div className="rank-list">
              {top3.map((row, idx) => (
                <div key={row.id} className="rank-row">
                  <span>
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} <strong>{row.player_name}</strong>
                  </span>
                  <span className="rank-score">{row.score} pts</span>
                </div>
              ))}
            </div>
          </div>

          {recentEvents.length > 0 && (
            <div className="card">
              <span className="label">Actividad en vivo</span>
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