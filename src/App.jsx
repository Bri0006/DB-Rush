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

  const canvasRef = useRef(null);
  const stateRef = useRef({
    running: false,
    score: 0,
    boltsSliced: 0,
    goldenSliced: 0,
    combo: 0,
    maxCombo: 0,
    x2Until: 0,
    entities: [],
    particles: [],
    trail: [],
    pointerDown: false,
    lastSpawn: 0,
    spawnInterval: 820,
    startTime: 0,
  });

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
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
        osc.start();
        osc.stop(ctx.currentTime + 0.09);
      } else if (type === 'gold') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(780, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1480, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.16, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.19);
        osc.start();
        osc.stop(ctx.currentTime + 0.19);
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

  const spawnParticles = (x, y, color, count = 12) => {
    const s = stateRef.current;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 2 + Math.random() * 5;
      s.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        color,
        size: 3 + Math.random() * 4,
      });
    }
  };

  const finishGame = async (reason) => {
    const s = stateRef.current;
    if (!s.running) return;
    s.running = false;
    setEndReason(reason);
    setX2Active(false);

    if (reason === 'bug_hit') {
      setGlitch(true);
      playTone('bug');
      setTimeout(() => setGlitch(false), 600);
    }

    const cleanName = (playerName || '').trim() || `Guardian_${Math.floor(100 + Math.random() * 900)}`;
    const finalScore = s.score;

    setSaving(true);
    setScreen('gameover');

    const { data: inserted } = await supabase
      .from('game_scores')
      .insert({
        player_name: cleanName,
        score: finalScore,
        bolts_sliced: s.boltsSliced,
        golden_bolts_sliced: s.goldenSliced,
        max_combo: s.maxCombo,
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
    setRankInfo({ player_rank: null, total_players: null });

    stateRef.current = {
      running: true,
      score: 0,
      boltsSliced: 0,
      goldenSliced: 0,
      combo: 0,
      maxCombo: 0,
      x2Until: 0,
      entities: [],
      particles: [],
      trail: [],
      pointerDown: false,
      lastSpawn: 0,
      spawnInterval: 820,
      startTime: performance.now(),
    };

    setScreen('playing');
  };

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

  useEffect(() => {
    if (screen !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight - 67;
    };
    resize();
    window.addEventListener('resize', resize);

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (e.touches && e.touches[0]) {
        return {
          x: e.touches[0].clientX - rect.left,
          y: e.touches[0].clientY - rect.top,
        };
      }
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const checkSlice = (x, y) => {
      const s = stateRef.current;
      if (!s.running) return;
      const now = performance.now();
      const multiplier = now < s.x2Until ? 2 : 1;

      for (const ent of s.entities) {
        if (ent.sliced) continue;
        const dist = Math.hypot(x - ent.x, y - ent.y);
        if (dist <= ent.radius + 16) {
          ent.sliced = true;

          if (ent.kind === 'bug') {
            spawnParticles(ent.x, ent.y, '#ef4444', 24);
            finishGame('bug_hit');
            return;
          }

          s.combo += 1;
          if (s.combo > s.maxCombo) s.maxCombo = s.combo;
          setCombo(s.combo);

          const bonusCombo = s.combo > 0 && s.combo % 5 === 0 ? 15 : 0;

          if (ent.kind === 'gold') {
            s.goldenSliced += 1;
            s.x2Until = now + 5000;
            setX2Active(true);
            s.score += (25 + bonusCombo) * multiplier;
            playTone('gold');
            spawnParticles(ent.x, ent.y, '#facc15', 22);
          } else {
            s.boltsSliced += 1;
            s.score += (10 + bonusCombo) * multiplier;
            playTone('bolt');
            spawnParticles(ent.x, ent.y, '#3ecf8e', 14);
          }

          setScore(s.score);
        }
      }
    };

    const onDown = (e) => {
      stateRef.current.pointerDown = true;
      const pos = getPos(e);
      stateRef.current.trail = [{ ...pos, t: performance.now() }];
      checkSlice(pos.x, pos.y);
    };

    const onMove = (e) => {
      const s = stateRef.current;
      const pos = getPos(e);
      if (s.pointerDown || e.type === 'mousemove') {
        s.trail.push({ ...pos, t: performance.now() });
      }
      if (s.pointerDown) {
        checkSlice(pos.x, pos.y);
      }
    };

    const onUp = () => {
      stateRef.current.pointerDown = false;
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('touchstart', onDown, { passive: true });
    canvas.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onUp);

    let animId;
    const loop = (now) => {
      const s = stateRef.current;
      if (!s.running) return;

      if (s.x2Until > 0 && now >= s.x2Until) {
        s.x2Until = 0;
        setX2Active(false);
      }

      const elapsedSec = (now - s.startTime) / 1000;
      const currentInterval = Math.max(430, s.spawnInterval - elapsedSec * 8);

      if (now - s.lastSpawn > currentInterval) {
        s.lastSpawn = now;
        const roll = Math.random();
        let kind = 'bolt';
        if (roll < 0.24) kind = 'bug';
        else if (roll < 0.38) kind = 'gold';

        const margin = 70;
        const x = margin + Math.random() * Math.max(120, canvas.width - margin * 2);
        const y = canvas.height + 30;
        const vx = (canvas.width / 2 - x) * (0.002 + Math.random() * 0.0025) + (Math.random() - 0.5) * 2.2;
        const vy = -(Math.sqrt(canvas.height) * (0.48 + Math.random() * 0.14)) * (kind === 'gold' ? 1.12 : 1);

        s.entities.push({
          kind,
          x,
          y,
          vx,
          vy,
          radius: kind === 'gold' ? 28 : 26,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 0.12,
          sliced: false,
        });
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = now < s.x2Until ? 'rgba(250, 204, 21, 0.08)' : 'rgba(62, 207, 142, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < canvas.width; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, canvas.height);
        ctx.stroke();
      }
      for (let gy = 0; gy < canvas.height; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(canvas.width, gy);
        ctx.stroke();
      }

      const gravity = 0.24;
      s.entities = s.entities.filter((ent) => {
        ent.x += ent.vx;
        ent.y += ent.vy;
        ent.vy += gravity;
        ent.rotation += ent.vRot;

        if (!ent.sliced) {
          ctx.save();
          ctx.translate(ent.x, ent.y);
          ctx.rotate(ent.rotation);

          if (ent.kind === 'bolt') {
            ctx.fillStyle = '#3ecf8e';
            ctx.shadowColor = '#3ecf8e';
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.moveTo(6, -24);
            ctx.lineTo(-14, 2);
            ctx.lineTo(-1, 2);
            ctx.lineTo(-6, 24);
            ctx.lineTo(14, -2);
            ctx.lineTo(1, -2);
            ctx.closePath();
            ctx.fill();
          } else if (ent.kind === 'gold') {
            ctx.shadowColor = '#facc15';
            ctx.shadowBlur = 24;
            ctx.beginPath();
            ctx.arc(0, 0, 26, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
            ctx.fill();

            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.moveTo(7, -25);
            ctx.lineTo(-15, 2);
            ctx.lineTo(-1, 2);
            ctx.lineTo(-7, 25);
            ctx.lineTo(15, -2);
            ctx.lineTo(1, -2);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillStyle = '#ef4444';
            ctx.shadowColor = '#ef4444';
            ctx.shadowBlur = 16;
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#fca5a5';
            ctx.lineWidth = 3;
            for (let i = -1; i <= 1; i++) {
              ctx.beginPath();
              ctx.moveTo(-20, i * 8);
              ctx.lineTo(-30, i * 12);
              ctx.moveTo(20, i * 8);
              ctx.lineTo(30, i * 12);
              ctx.stroke();
            }

            ctx.fillStyle = '#090d16';
            ctx.font = 'bold 12px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('BUG', 0, 1);
          }

          ctx.restore();
        }

        return ent.y < canvas.height + 90 && !ent.sliced;
      });

      s.particles = s.particles.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.03;
        if (p.life <= 0) return false;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return true;
      });

      s.trail = s.trail.filter((pt) => now - pt.t < 160);
      if (s.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = now < s.x2Until ? '#facc15' : '#3ecf8e';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        s.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousedown', onDown);
      canvas.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('touchstart', onDown);
      canvas.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
  }, [screen]);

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
              Mantén presionado y desliza para cortar <strong>rayos verdes</strong> (+10 pts), atrapa el{' '}
              <strong style={{ color: '#fde047' }}>Rayo Dorado (x2)</strong> y evita los{' '}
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
        <div className="game-area">
          <canvas ref={canvasRef} className="game-canvas" />
          {combo > 1 && <div className="combo-pill">🔥 Racha x{combo}</div>}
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