'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useGameSync } from '@/components/Culo/useCuloGame';
import Hand from '@/components/Culo/Hand';
import SharePanel from '@/components/Culo/SharePanel';
import CahCard, { FilledSentence } from './CahCard';
import {
  Seat, seatLayout, IconButton, Icons, Confetti, ZoomCard, GameLoader,
  HandInspector, avatarColor, shortName, useAnnouncer, Announcer,
} from '@/components/Table/Table';
import { useFlyers, Flyers } from '@/components/Table/Flyers';
import { useCroquetaTransition, HOME_BACKGROUND } from '@/components/Croquetas26/TransitionLayer';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'cartas-contra-la-humanidad');
const PATH = '/cartas-contra-la-humanidad';

function JoinForm({ onJoin }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <form
      className="tbl-join tbl-join--cah"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { await onJoin(name.trim() || 'Invitada'); } catch (err) { setError(err.message); setBusy(false); }
      }}
    >
      <div className="tbl-join__cards" aria-hidden="true">
        <CahCard color="black" text="Me han invitado a jugar a ____." />
        <CahCard text="Cartas contra la Humanidad" />
      </div>
      <input className="tbl-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus placeholder="Tu nombre" aria-label="Tu nombre" />
      <button className="gbtn gbtn--primary gbtn--block" disabled={busy}>{busy ? 'Entrando…' : 'Sentarme'}</button>
      {error && <p className="tbl-join__error">{error}</p>}
    </form>
  );
}

export default function CahTable({ gameId }) {
  const { view, cards, error, notFound, act, join } = useGameSync(gameId, { api: '/api/cah', prefix: 'cah' });
  const [selected, setSelected] = useState([]);
  const [pending, setPending] = useState([]);
  const [pickedAnswer, setPickedAnswer] = useState(null);
  const [zoom, setZoom] = useState(null);
  const [inspect, setInspect] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const dropRef = useRef(null);
  const transition = useCroquetaTransition();
  const { flyers, launch } = useFlyers();

  const you = view && view.you >= 0 ? view.you : -1;
  const me = you >= 0 ? view.seats[you] : null;
  const serverHand = me?.hand || [];
  const hand = serverHand.filter(id => !pending.includes(id));
  const isCzar = view && view.czar === you && view.phase !== 'lobby';
  const pick = view?.black?.pick || 1;
  const blackText = view?.black ? cards[view.black.id]?.text : '';
  const hasSubmitted = view?.submitted?.includes(you) || pending.length > 0;
  const canSubmit = view?.phase === 'submitting' && !isCzar && !hasSubmitted && you >= 0;

  useEffect(() => {
    setPending(p => (p.length ? p.filter(id => serverHand.includes(id)) : p));
  }, [serverHand.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSelected(sel => sel.filter(id => hand.includes(id))); }, [hand.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPickedAnswer(null); setSelected([]); }, [view?.round]);

  // Anuncios temporales en los momentos clave de cada ronda
  const [announcement, announce] = useAnnouncer();
  const prev = useRef({});
  useEffect(() => {
    if (!view || you < 0) return;
    const p = prev.current;
    const czar = shortName(view.seats[view.czar]?.name);
    if (view.phase === 'submitting' && view.round !== p.round) {
      announce(`Ronda ${view.round}`, view.czar === you ? 'Eres el Zar 👑 · esta vez eliges tú' : `Zar: ${czar} · elige tu respuesta`, 'accent', 1700);
    }
    if (view.phase === 'judging' && p.phase !== 'judging') {
      announce(view.czar === you ? '¡A elegir!' : 'Respuestas sobre la mesa', view.czar === you ? 'Toca tu favorita' : `${czar} está eligiendo`, 'accent', 1400);
    }
    if (view.phase === 'result' && p.phase !== 'result' && view.winner) {
      announce(view.winner.seat === you ? '¡Punto para ti!' : `Punto para ${shortName(view.seats[view.winner.seat]?.name)}`, null, 'win', 1700);
    }
    prev.current = { round: view.round, phase: view.phase };
  }, [view?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id) => {
    if (!canSubmit) { setZoom(id); return; }
    setSelected(sel => (sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id].slice(-pick)));
  };

  const submit = async (ids = selected) => {
    if (!canSubmit) return;
    let list = ids;
    if (pick === 1) list = ids.slice(-1);
    else if (ids.length < pick) list = [...selected.filter(x => !ids.includes(x)), ...ids].slice(-pick);
    if (list.length !== pick) { setSelected(list); return; }
    launch(list, dropRef.current, (id) => <CahCard text={cards[id]?.text} />, { width: 110 });
    setPending(list);
    setSelected([]);
    if (!(await act({ type: 'submit', cards: list }))) setPending([]);
  };

  const goHome = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    transition.exit({ key: 'cah-exit', seed: section.seed, accent: section.accent, background: HOME_BACKGROUND }, '/');
  };

  if (notFound) {
    return (
      <main className="tbl tbl--cah tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <div className="tbl-join">
          <p className="tbl-join__title">Esta partida ya no existe.</p>
          <Link className="gbtn gbtn--primary gbtn--block" href={PATH}>Montar otra</Link>
        </div>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="tbl tbl--cah tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <GameLoader label="Barajando cartas horribles…" accent={section.accent} seed={section.seed} theme="cah" />
      </main>
    );
  }
  if (you < 0) {
    return (
      <main className="tbl tbl--cah tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <JoinForm onJoin={join} />
      </main>
    );
  }

  const others = view.seats.map((_, i) => i).filter(i => i !== you);
  const positions = seatLayout(others.length);
  const czarName = shortName(view.seats[view.czar]?.name);
  const pendingCount = view.seats.length - 1 - view.submitted.length;
  const revealed = view.phase === 'judging' || view.phase === 'result' || view.phase === 'gameOver';
  const winnerSeat = view.winner?.seat;
  const previewAnswers = selected.map(id => cards[id]?.text || '');


  const blackContent = view.phase === 'submitting' && previewAnswers.length
    ? <FilledSentence black={blackText} answers={previewAnswers} />
    : (view.phase === 'result' || view.phase === 'gameOver') && view.winner
      ? <FilledSentence black={blackText} answers={view.winner.cards.map(id => cards[id]?.text)} />
      : blackText;

  const statusFor = (idx) => {
    if (view.phase === 'lobby') return null;
    if (idx === view.czar) return { text: view.phase === 'judging' ? 'Eligiendo…' : 'Zar', tone: 'hot', key: `czar-${view.round}` };
    if (view.phase === 'submitting') {
      return view.submitted.includes(idx)
        ? { text: '✓ Lista', tone: 'win', key: `done-${view.round}` }
        : { text: 'Pensando', tone: 'muted', key: `think-${view.round}` };
    }
    if ((view.phase === 'result' || view.phase === 'gameOver') && idx === winnerSeat) return { text: '+1 punto', tone: 'win', key: `win-${view.round}` };
    return null;
  };

  return (
    <main className="tbl tbl--cah" style={{ '--accent': section.accent }}>
      <div className="tbl__bg" aria-hidden="true" />

      <header className="tbl__hud">
        <IconButton as={Link} href="/" label="Volver a Croquetas 26" onClick={goHome}>{Icons.back}</IconButton>
        <div className="tbl__title">
          <strong>Cartas contra la Humanidad</strong>
          <span>Ronda {Math.max(1, view.round)} · a {view.target} puntos · llevas {me.score}</span>
        </div>
        <IconButton label="Invitar con QR" onClick={() => setShowShare(true)}>{Icons.qr}</IconButton>
      </header>

      <div className="tbl__table" aria-hidden="true"><div className="tbl__felt" /></div>

      <div className={`tbl-seats ${others.length > 5 ? 'is-crowded' : ''}`}>
        {others.map((idx, k) => {
          const s = view.seats[idx];
          const working = (view.phase === 'submitting' && !view.submitted.includes(idx) && idx !== view.czar)
            || (view.phase === 'judging' && idx === view.czar);
          return (
            <Seat
              key={idx}
              seat={s}
              index={idx}
              pos={positions[k]}
              active={working}
              thinking={s.kind === 'bot' && working}
              status={statusFor(idx)}
              badge={idx === view.czar && view.phase !== 'lobby' ? '👑' : null}
              highlight={idx === winnerSeat && (view.phase === 'result' || view.phase === 'gameOver')}
            >
              <span className={`tbl-score ${idx === winnerSeat && view.phase === 'result' ? 'is-bump' : ''}`} key={`${idx}-${s.score}`}>{s.score}</span>
            </Seat>
          );
        })}
      </div>

      <section ref={dropRef} className={`tbl-center tbl-center--cah ${canSubmit ? 'is-ready' : ''}`} aria-label="Mesa">
        {view.phase === 'lobby' ? (
          <div className="tbl-lobbybar">
            <div className="tbl-lobbybar__row">
              {you === view.host && (
                <button type="button" className="gbtn gbtn--ghost gbtn--sm" onClick={() => act({ type: 'removeBot' })} aria-label="Quitar bot">− 🤖</button>
              )}
              <span className="tbl-lobbybar__count">{view.seats.length} en la mesa</span>
              {you !== view.host && <p className="tbl-wait">Esperando a que empiece {czarName && shortName(view.seats[view.host]?.name)}…</p>}
              {you === view.host && (
                <button type="button" className="gbtn gbtn--ghost gbtn--sm" onClick={() => act({ type: 'addBot' })} aria-label="Añadir bot">+ 🤖</button>
              )}
            </div>
            {you === view.host && (
              <select className="tbl-select" value={view.target} onChange={(e) => act({ type: 'target', value: e.target.value })} aria-label="Puntos para ganar">
                {[3, 5, 7, 10].map(n => <option key={n} value={n}>Partida a {n} puntos</option>)}
              </select>
            )}
            <div className="tbl-lobbybar__row">
              <button type="button" className="gbtn gbtn--ghost" onClick={() => setShowShare(true)}>
                <span className="gbtn__icon">{Icons.qr}</span>Invitar
              </button>
              {you === view.host && (
                <button type="button" className="gbtn gbtn--primary gbtn--xl" onClick={() => act({ type: 'start' })}>
                  <span className="gbtn__icon">{Icons.deal}</span>Empezar
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {view.black && (
              <div className={`tbl-black ${view.phase === 'result' ? 'is-won' : ''}`} key={view.black.id}>
                <CahCard color="black" pick={pick}>{blackContent}</CahCard>
              </div>
            )}
            <div className={`tbl-answers ${revealed ? 'is-revealed' : ''} n-${Math.max(view.answers.length, view.submitted.length)}`}>
              {!revealed && view.submitted.map((seat, k) => (
                <div key={seat} className="tbl-answer is-facedown" style={{ '--k': k }}>
                  <div className="cah-card cah-card--white cah-card--back" />
                </div>
              ))}
              {revealed && view.answers.map((a, k) => {
                const isWinner = view.pickedIndex === a.index;
                const isPicked = pickedAnswer === a.index;
                return (
                  <button
                    key={a.index}
                    type="button"
                    className={`tbl-answer ${isWinner ? 'is-winner' : ''} ${isPicked ? 'is-picked' : ''} ${view.pickedIndex !== null && !isWinner ? 'is-loser' : ''}`}
                    style={{ '--k': k }}
                    disabled={!(isCzar && view.phase === 'judging')}
                    onClick={() => setPickedAnswer(a.index)}
                    onDoubleClick={() => isCzar && view.phase === 'judging' && act({ type: 'choose', index: a.index })}
                  >
                    <span className="tbl-answer__flip">
                      {a.cards.map((id, j) => (
                        <CahCard key={id} text={cards[id]?.text} compact order={a.cards.length > 1 ? j + 1 : null} />
                      ))}
                    </span>
                    {a.seat !== null && (
                      <span className="tbl-answer__who" style={{ '--c': avatarColor(a.seat) }}>
                        {a.seat === you ? 'Tú' : shortName(view.seats[a.seat]?.name)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {view.phase === 'submitting' && (
          <span className="tbl-progress" aria-label={`Faltan ${pendingCount} respuestas`}>
            {view.submitted.length}/{view.seats.length - 1}
          </span>
        )}
      </section>

      <Announcer item={announcement} />

      <div className="tbl__actions">
        {error && <span className="tbl-error" role="alert">{error}</span>}
        <button type="button" className="gbtn gbtn--round" onClick={() => setInspect(true)} aria-label="Ver mi mano en grande" title="Ver mi mano">
          <span className="gbtn__icon">{Icons.cards}</span>
        </button>
        {canSubmit && (
          <button type="button" className="gbtn gbtn--primary" disabled={selected.length !== pick} onClick={() => submit()}>
            <span className="gbtn__icon">{Icons.play}</span>
            {selected.length === pick ? 'Jugar' : `Elige ${pick - selected.length} más`}
          </button>
        )}
        {isCzar && view.phase === 'judging' && (
          <button type="button" className="gbtn gbtn--primary" disabled={pickedAnswer === null} onClick={() => act({ type: 'choose', index: pickedAnswer })}>
            <span className="gbtn__icon">{Icons.crown}</span>¡Esta gana!
          </button>
        )}
        {view.phase === 'result' && (
          <button type="button" className="gbtn gbtn--ghost" onClick={() => act({ type: 'next' })}>
            <span className="gbtn__icon">{Icons.pass}</span>Siguiente ronda
          </button>
        )}
      </div>

      <Flyers flyers={flyers} />

      <Hand
        hand={hand}
        cards={cards}
        selected={selected}
        onToggle={toggle}
        onZoom={setZoom}
        dealKey={view.phase === 'lobby' ? null : 'dealt'}
        dropZoneRef={dropRef}
        disabled={!canSubmit}
        onDropOnTable={(ids) => submit(ids)}
        labelFor={(id) => cards[id]?.text || id}
        renderCard={(id, small) => (
          <CahCard text={cards[id]?.text} compact={small} order={selected.includes(id) && pick > 1 ? selected.indexOf(id) + 1 : null} />
        )}
      />

      {view.phase === 'result' && <Confetti pieces={40} />}

      {view.phase === 'gameOver' && (
        <div className="tbl-overlay">
          <Confetti />
          <div className="tbl-podium">
            <p className="tbl-podium__title">¡{winnerSeat === you ? 'Has ganado' : `${shortName(view.seats[winnerSeat]?.name)} gana`}!</p>
            <ol className="tbl-scores">
              {[...view.seats.map((s, i) => ({ ...s, i }))].sort((a, b) => b.score - a.score).map((s, k) => (
                <li key={s.i} style={{ '--d': `${k * 0.12}s` }}>
                  <b>{s.score}</b> {shortName(s.name)}{s.i === you ? ' (tú)' : ''}
                </li>
              ))}
            </ol>
            {you === view.host
              ? <button type="button" className="gbtn gbtn--primary gbtn--xl" onClick={() => act({ type: 'start' })}><span className="gbtn__icon">{Icons.deal}</span>Otra partida</button>
              : <p className="tbl-muted">El anfitrión puede empezar otra.</p>}
          </div>
        </div>
      )}

      {inspect && (
        <HandInspector
          hand={hand}
          selected={selected}
          onToggle={canSubmit ? toggle : undefined}
          onClose={() => setInspect(false)}
          render={(id) => <CahCard text={cards[id]?.text} />}
        />
      )}

      {zoom && cards[zoom] && (
        <ZoomCard onClose={() => setZoom(null)}><CahCard text={cards[zoom].text} /></ZoomCard>
      )}

      {showShare && (
        <div className="tbl-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowShare(false); }}>
          <SharePanel gameId={gameId} path={PATH} title="Cartas contra la Humanidad · Croquetas 26" onClose={() => setShowShare(false)} />
        </div>
      )}
    </main>
  );
}
