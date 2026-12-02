'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCuloGame } from './useCuloGame';
import Hand from './Hand';
import CardFace, { CardBack } from './CardFace';
import SharePanel from './SharePanel';
import { ROLE_LABELS, rankOf, validatePlay, numberLabel, parseCard, MIN_SEATS, MAX_SEATS } from '@/lib/culo/engine';
import {
  Seat, seatLayout, IconButton, Icons, Confetti, ZoomCard, GameLoader,
  HandInspector, avatarColor, shortName, useSeatStatus, useAnnouncer, Announcer,
} from '@/components/Table/Table';
import { useFlyers, Flyers } from '@/components/Table/Flyers';
import { useCroquetaTransition, HOME_BACKGROUND } from '@/components/Croquetas26/TransitionLayer';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'el-culo');
const ROLE_EMOJI = { presi: '👑', vice: '🎩', neutro: '😐', viceculo: '🧻', culo: '🍑' };
const playLabel = (p) => (p ? `${p.count > 1 ? `${p.count} × ` : ''}${numberLabel(parseCard(p.cards[0]).number)}` : '');

// Texto corto de la última acción de un rival (bajo su nombre)
const statusOf = (e) => {
  if (!e) return null;
  switch (e.kind) {
    case 'play': return { text: `Echó ${e.short}`, tone: 'play', key: e.t };
    case 'salto': return { text: `¡Salto! ${e.short}`, tone: 'hot', key: e.t };
    case 'pass': return { text: 'Pasa', tone: 'muted', key: e.t };
    case 'skipped': return { text: 'Saltado', tone: 'muted', key: e.t };
    case 'out': return { text: '¡Fuera!', tone: 'win', key: e.t };
    case 'give': return { text: 'Cartas dadas', tone: 'muted', key: e.t };
    case 'clear': return { text: 'Sale', tone: 'play', key: e.t };
    default: return null;
  }
};

function JoinForm({ onJoin, full }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <form
      className="tbl-join"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { await onJoin(name.trim() || 'Invitada'); } catch (err) { setError(err.message); setBusy(false); }
      }}
    >
      <span className="tbl-join__emoji" aria-hidden="true">🍑</span>
      <p className="tbl-join__title">Te han invitado a jugar al Culo</p>
      {full ? (
        <p className="tbl-join__error">La mesa está llena.</p>
      ) : (
        <>
          <input className="tbl-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus placeholder="Tu nombre" aria-label="Tu nombre" />
          <button className="gbtn gbtn--primary gbtn--block" disabled={busy}>{busy ? 'Entrando…' : 'Sentarme a la mesa'}</button>
          {error && <p className="tbl-join__error">{error}</p>}
        </>
      )}
    </form>
  );
}

export default function CuloTable({ gameId }) {
  const { view, cards, error, notFound, act, join } = useCuloGame(gameId);
  const [selected, setSelected] = useState([]);
  const [pending, setPending] = useState([]);
  const [zoom, setZoom] = useState(null);
  const [inspect, setInspect] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [trick, setTrick] = useState([]);
  const [clearing, setClearing] = useState(false);
  const dropRef = useRef(null);
  const transition = useCroquetaTransition();
  const { flyers, launch } = useFlyers();

  const you = view && view.you >= 0 ? view.you : -1;
  const me = you >= 0 ? view.seats[you] : null;
  const serverHand = me?.hand || [];
  const hand = serverHand.filter(id => !pending.includes(id));
  const myExchange = view?.phase === 'exchange' ? view.exchange.find(e => e.from === you && !e.done) : null;
  const myTurn = view?.phase === 'playing' && view.turn === you;

  // Las cartas jugadas dejan de estar "pendientes" cuando el servidor las quita
  useEffect(() => {
    setPending(p => (p.length ? p.filter(id => serverHand.includes(id)) : p));
  }, [serverHand.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setSelected(sel => sel.filter(id => hand.includes(id)));
  }, [hand.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pila de la baza (cliente): se acumulan jugadas y se barre al limpiar
  const lastAt = view?.lastPlay?.at;
  useEffect(() => {
    if (!view) return undefined;
    if (view.lastPlay) {
      setClearing(false);
      setTrick(t => (t.some(p => p.at === view.lastPlay.at) ? t : [...t, {
        ...view.lastPlay,
        rot: Math.random() * 24 - 12,
        dx: Math.random() * 20 - 10,
        dy: Math.random() * 12 - 6,
      }].slice(-4)));
    } else if (trick.length) {
      setClearing(true);
      const t = setTimeout(() => { setTrick([]); setClearing(false); }, 650);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [lastAt, view?.round]); // eslint-disable-line react-hooks/exhaustive-deps

  // Estado de cada rival desde que empezó la baza actual
  const log = view?.log || [];
  const trickStart = useMemo(() => {
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i].kind === 'clear') return log[i].t;
    }
    return 0;
  }, [log]);
  const seatStatus = useSeatStatus(log, trickStart);

  // Anuncios temporales al cambiar el estado (en vez de textos fijos en pantalla)
  const [announcement, announce] = useAnnouncer();
  const prev = useRef({});
  useEffect(() => {
    if (!view || you < 0) return;
    const p = prev.current;
    const turnName = view.turn !== null ? shortName(view.seats[view.turn]?.name) : '';
    if (p.round !== undefined && view.round !== p.round && view.phase !== 'lobby') {
      announce(`Mano ${view.round}`, view.phase === 'exchange' ? 'Intercambio de cartas' : `Sale ${turnName}`, 'accent', 1500);
    } else if (p.round === undefined && view.phase === 'playing' && view.round === 1 && !view.lastPlay) {
      announce('¡A jugar!', `Sale ${turnName}, que tiene el 3 de oros`, 'accent', 1600);
    }
    if (myExchange && !p.myExchange) {
      announce(`Dale ${myExchange.count} carta${myExchange.count > 1 ? 's' : ''}`, `a ${shortName(view.seats[myExchange.to].name)} · ${ROLE_LABELS[view.seats[myExchange.to].role]}`, 'accent', 1700);
    }
    if (p.hadPlay && !view.lastPlay && view.phase === 'playing') {
      announce('Mesa limpia', view.turn === you ? 'Sales tú' : `Sale ${turnName}`, 'muted', 1100);
    }
    if (myTurn && !p.myTurn) {
      announce('Tu turno', view.lastPlay ? `Supera ${playLabel(view.lastPlay)} o pasa` : 'Echa lo que quieras', 'accent', 1200);
    }
    prev.current = { round: view.round, myTurn, hadPlay: !!view.lastPlay, myExchange: !!myExchange };
  }, [view?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const hypothetical = (ids) => validatePlay(
    { ...view, seats: view.seats.map((s, i) => ({ hand: i === you ? serverHand : [] })) }, you, ids
  );

  const toggle = (id) => {
    if (!myTurn && !myExchange) { setZoom(id); return; }
    setSelected((sel) => {
      if (sel.includes(id)) return sel.filter(x => x !== id);
      if (myExchange) return sel.length >= myExchange.count ? [...sel.slice(1), id] : [...sel, id];
      const same = sel.filter(x => rankOf(x) === rankOf(id));
      return [...same, id].slice(-4);
    });
  };

  const playError = useMemo(() => {
    if (!view || !myTurn || selected.length === 0) return null;
    return hypothetical(selected);
  }, [view, myTurn, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = async (ids = selected) => {
    if (myExchange) {
      if (ids.length !== myExchange.count) return;
      setPending(ids);
      if (await act({ type: 'give', cards: ids })) setSelected([]); else setPending([]);
      return;
    }
    if (!myTurn || hypothetical(ids)) return;
    launch(ids, dropRef.current, (id) => <CardFace id={id} card={cards[id]} />);
    setPending(ids);
    setSelected([]);
    if (!(await act({ type: 'play', cards: ids }))) setPending([]);
  };

  const goHome = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    transition.exit({ key: 'culo-exit', seed: section.seed, accent: section.accent, background: HOME_BACKGROUND }, '/');
  };

  if (notFound) {
    return (
      <main className="tbl tbl--culo tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <div className="tbl-join">
          <p className="tbl-join__title">Esta partida ya no existe.</p>
          <Link className="gbtn gbtn--primary gbtn--block" href="/el-culo">Montar otra</Link>
        </div>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="tbl tbl--culo tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <GameLoader label="Barajando…" accent={section.accent} seed={section.seed} />
      </main>
    );
  }
  if (you < 0) {
    return (
      <main className="tbl tbl--culo tbl--center" style={{ '--accent': section.accent }}>
        <div className="tbl__bg" aria-hidden="true" />
        <JoinForm onJoin={join} full={!view.seats.some(s => s.kind === 'bot')} />
      </main>
    );
  }

  const N = view.seats.length;
  const opponents = Array.from({ length: N - 1 }, (_, k) => (you + k + 1) % N);
  const positions = seatLayout(opponents.length);
  const posOf = (seat) => {
    const k = opponents.indexOf(seat);
    return k >= 0 ? positions[k] : { fx: 0, fy: 1.6 };
  };
  const lastPlay = view.lastPlay;
  const turnSeat = view.turn;
  const canAct = (myTurn && selected.length > 0 && !playError) || (myExchange && selected.length === myExchange.count);
  const exchangeTo = myExchange ? shortName(view.seats[myExchange.to].name) : '';

  return (
    <main className="tbl tbl--culo" style={{ '--accent': section.accent }}>
      <div className="tbl__bg" aria-hidden="true" />

      <header className="tbl__hud">
        <IconButton as={Link} href="/" label="Volver a Croquetas 26" onClick={goHome}>{Icons.back}</IconButton>
        <div className="tbl__title">
          <strong>El Culo</strong>
          <span>Mano {Math.max(1, view.round)}{me.role ? ` · eres ${ROLE_EMOJI[me.role]} ${ROLE_LABELS[me.role]}` : ''}</span>
        </div>
        <IconButton label="Invitar con QR" onClick={() => setShowShare(true)}>{Icons.qr}</IconButton>
      </header>

      <div className="tbl__table" aria-hidden="true"><div className="tbl__felt" /></div>

      <div className="tbl-seats">
        {opponents.map((idx, k) => {
          const s = view.seats[idx];
          const backs = Math.min(s.count, 10);
          const st = statusOf(seatStatus[idx]);
          return (
            <Seat
              key={idx}
              seat={s}
              index={idx}
              pos={positions[k]}
              active={turnSeat === idx || (view.phase === 'exchange' && view.exchange.some(e => e.from === idx && !e.done))}
              thinking={turnSeat === idx && s.kind === 'bot'}
              status={view.phase === 'playing' ? st : null}
              bubble={lastPlay?.salto && lastPlay.seat === idx ? '¡Salto!' : null}
              badge={s.role ? ROLE_EMOJI[s.role] : null}
            >
              <div className="tbl-fan">
                {Array.from({ length: backs }, (_, i) => (
                  <CardBack key={i} className="tbl-fan__card" style={{ '--k': i - (backs - 1) / 2 }} />
                ))}
                <span className="tbl-fan__count">{s.count}</span>
              </div>
            </Seat>
          );
        })}
      </div>

      <section ref={dropRef} className={`tbl-center ${myTurn ? 'is-ready' : ''}`} aria-label="Mesa">
        {view.phase === 'lobby' ? (
          <div className="tbl-lobbybar">
            {you === view.host ? (
              <div className="tbl-seg" role="radiogroup" aria-label="Jugadores">
                {Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => MIN_SEATS + i).map(n => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={N === n}
                    className={`tbl-seg__opt ${N === n ? 'is-on' : ''}`}
                    onClick={() => act({ type: 'seats', value: n })}
                  >
                    <b>{n}</b>
                    <small>{Math.floor(40 / n)}{40 % n ? '-' + Math.ceil(40 / n) : ''} cartas</small>
                  </button>
                ))}
              </div>
            ) : (
              <p className="tbl-wait">Esperando a que reparta {shortName(view.seats[view.host]?.name)}…</p>
            )}
            <div className="tbl-lobbybar__row">
              <button type="button" className="gbtn gbtn--ghost" onClick={() => setShowShare(true)}>
                <span className="gbtn__icon">{Icons.qr}</span>Invitar
              </button>
              {you === view.host && (
                <button type="button" className="gbtn gbtn--primary gbtn--xl" onClick={() => act({ type: 'start' })}>
                  <span className="gbtn__icon">{Icons.deal}</span>Repartir
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={`tbl-pile ${clearing ? 'is-clearing' : ''}`}>
            {trick.map((p, k) => {
              const o = posOf(p.seat);
              const top = k === trick.length - 1;
              const depth = trick.length - 1 - k;
              return (
                <div
                  key={p.at}
                  className={`tbl-pile__play ${top ? 'is-top' : ''} ${p.seat === you ? 'is-mine' : ''}`}
                  style={{
                    '--rot': `${top ? p.rot * 0.2 : p.rot}deg`,
                    '--dx': `${top ? 0 : p.dx}px`,
                    '--dy': `${top ? 0 : p.dy - 8 * depth}px`,
                    '--fx': o.fx,
                    '--fy': o.fy,
                    zIndex: k,
                  }}
                >
                  {p.cards.map((id, j) => (
                    <div key={id} className="tbl-pile__card" style={{ '--j': j - (p.cards.length - 1) / 2 }}>
                      <CardFace id={id} card={cards[id]} compact={!top} />
                    </div>
                  ))}
                  {top && <span className="tbl-pile__who" style={{ '--c': avatarColor(p.seat) }}>{p.seat === you ? 'Tú' : shortName(view.seats[p.seat]?.name)}</span>}
                </div>
              );
            })}
            {!trick.length && view.phase === 'playing' && <span className="tbl-pile__empty">Mesa limpia</span>}
          </div>
        )}
        {lastPlay?.salto && <span className="tbl-flash" key={`salto-${lastPlay.at}`}>¡SALTO!</span>}
      </section>

      <Announcer item={announcement} />

      <div className="tbl__actions">
        {error && <span className="tbl-error" role="alert">{error}</span>}
        <button type="button" className="gbtn gbtn--round" onClick={() => setInspect(true)} aria-label="Ver mi mano en grande" title="Ver mi mano">
          <span className="gbtn__icon">{Icons.cards}</span>
        </button>
        {view.phase === 'playing' && (
          <>
            <button type="button" className="gbtn gbtn--ghost" disabled={!myTurn || !lastPlay} onClick={() => act({ type: 'pass' })}>
              <span className="gbtn__icon">{Icons.pass}</span>Paso
            </button>
            <button type="button" className="gbtn gbtn--primary" disabled={!canAct} onClick={() => play()}>
              <span className="gbtn__icon">{Icons.play}</span>
              {selected.length ? `Echar${selected.length > 1 ? ` ${selected.length}` : ''}` : 'Echar'}
            </button>
          </>
        )}
        {myExchange && (
          <button type="button" className="gbtn gbtn--primary" disabled={!canAct} onClick={() => play()}>
            <span className="gbtn__icon">{Icons.play}</span>Dar a {exchangeTo} {selected.length}/{myExchange.count}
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
        dealKey={view.phase === 'lobby' ? null : `r${view.round}`}
        dropZoneRef={dropRef}
        disabled={!myTurn && !myExchange}
        onDropOnTable={(ids) => play(ids)}
      />

      {view.phase === 'roundEnd' && (
        <div className="tbl-overlay">
          <Confetti />
          <div className="tbl-podium">
            <p className="tbl-podium__title">Fin de la mano {view.round}</p>
            <div className="tbl-podium__steps">
              {[1, 0, 2, 3].map((pos) => {
                const idx = view.finishOrder[pos];
                if (idx === undefined) return null;
                const s = view.seats[idx];
                return (
                  <div key={idx} className={`tbl-podium__step pos-${pos}`} style={{ '--d': `${pos * 0.25}s` }}>
                    <span className="tbl-podium__emoji">{ROLE_EMOJI[s.role]}</span>
                    <span className="tbl-podium__name">{shortName(s.name)}{idx === you ? ' (tú)' : ''}</span>
                    <span className="tbl-podium__role">{ROLE_LABELS[s.role]}</span>
                  </div>
                );
              })}
            </div>
            <button type="button" className="gbtn gbtn--primary gbtn--xl" onClick={() => act({ type: 'start' })}>
              <span className="gbtn__icon">{Icons.deal}</span>Siguiente mano
            </button>
          </div>
        </div>
      )}

      {inspect && (
        <HandInspector
          hand={hand}
          selected={selected}
          onToggle={myTurn || myExchange ? toggle : undefined}
          onClose={() => setInspect(false)}
          render={(id) => <CardFace id={id} card={cards[id]} />}
        />
      )}

      {zoom && cards[zoom] && (
        <ZoomCard onClose={() => setZoom(null)}><CardFace id={zoom} card={cards[zoom]} /></ZoomCard>
      )}

      {showShare && (
        <div className="tbl-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowShare(false); }}>
          <SharePanel gameId={gameId} onClose={() => setShowShare(false)} />
        </div>
      )}
    </main>
  );
}
