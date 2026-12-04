'use client';

// La Mesa: la home ES el juego. Desde el mismo plano se juega a El Culo o a
// Cartas contra la Humanidad con quien esté en la sala global. El Dorito del
// juego elegido eres tú: sale del bol y se sienta delante de la cámara, de cara
// al corro; los demás jugadores son nachos del bol que cobran vida.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NachoTable from '../NachoTable';
import CardFace from '@/components/Culo/CardFace';
import CahCard, { FilledSentence } from '@/components/Cah/CahCard';
import { useAnnouncer, Announcer, ZoomCard, Confetti } from '@/components/Table/Table';
import { validatePlay, rankOf, ROLE_LABELS, numberLabel, parseCard } from '@/lib/culo/engine';
import { useMesa, useGameView } from './useMesa';
import { useTips, TipBox, unlockAudio, blip } from './Tips';

const TYPE_OF = { 'el-culo': 'culo', 'cartas-contra-la-humanidad': 'cah' };
const TITLE = { culo: 'El Culo', cah: 'Cartas contra la Humanidad' };

const playLabel = (lp) => {
  if (!lp) return '';
  const { number } = parseCard(lp.cards[0]);
  const n = lp.cards.length;
  return `${n > 1 ? `${n} × ` : ''}${numberLabel(number)}`;
};

export default function Mesa({ pieces, archive }) {
  const bridge = useRef({ state: { mode: 'home' }, shot: null });
  const [mode, setMode] = useState('home');
  const [gameType, setGameType] = useState(null);
  const [mySlug, setMySlug] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState([]);
  const [preview, setPreview] = useState(null); // respuesta de CCH ampliada
  const [onomas, setOnomas] = useState([]);
  const [localOffsets, setLocalOffsets] = useState({});
  const [roundAt, setRoundAt] = useState(0);
  const [localPokes, setLocalPokes] = useState([]);
  const [turnSeq, setTurnSeq] = useState(0);
  const [seatCount, setSeatCount] = useState(null); // sin valor por defecto: elegirlo reparte
  const [zoomId, setZoomId] = useState(null);
  const [inspect, setInspect] = useState(null); // carta en la esquina (clon informativo)
  const [mySubmitted, setMySubmitted] = useState({ round: -1, ids: [] });
  const [pending, setPending] = useState([]);
  const dropRef = useRef(null);
  const zoneRef = useRef(null); // zona de la mesa donde se sueltan las cartas
  const moveTimer = useRef(0);

  const mesa = useMesa(true);
  const me = mesa.identity;
  const roomGame = mesa.room?.game || null;
  const playing = mode === 'game' && roomGame && roomGame.type === gameType;
  const g = useGameView(playing ? roomGame.type : null, playing ? roomGame.id : null, me?.token);
  const view = playing ? g.view : null;
  const you = view ? view.you : -1;
  const cards = g.cards;
  const tips = useTips(bridge);
  const [ann, announce] = useAnnouncer();

  useEffect(() => { if (me?.name) setName(me.name); }, [me?.name]);

  // --- Puente con la escena 3D ---------------------------------------------------
  const pickGame = useCallback((piece) => {
    const type = TYPE_OF[piece.slug];
    if (!type) return;
    unlockAudio();
    setGameType(type);
    setMySlug(piece.slug);
    setMode('game');
    setSelected([]);
  }, []);

  const leave = () => {
    setMode('home');
    setSelected([]);
    setPreview(null);
  };

  bridge.current.onPickGame = pickGame;
  bridge.current.onUserGesture = unlockAudio;
  bridge.current.onPickAnswer = (index) => {
    if (!view || view.phase === 'submitting') return;
    const a = view.answers.find(x => x.index === index);
    if (a) setPreview(a);
  };
  bridge.current.onPoke = (to) => {
    mesa.act({ type: 'poke', to });
    setLocalPokes(p => [...p, { t: Date.now(), toName: to }].slice(-6));
  };
  bridge.current.onMoveMe = (off) => {
    const myName = seatName();
    setLocalOffsets(o => ({ ...o, [myName]: { ...off, at: Date.now() } }));
    clearTimeout(moveTimer.current);
    moveTimer.current = setTimeout(() => mesa.act({ type: 'move', x: off.x, z: off.z }), 250);
  };
  bridge.current.onOnoma = (x, y, text) => {
    const id = Date.now() + Math.random();
    setOnomas(o => [...o, { id, x, y, text }]);
    setTimeout(() => setOnomas(o => o.filter(k => k.id !== id)), 1100);
  };

  const seatName = () => (view && you >= 0 ? view.seats[you].name : me?.name || 'Tú');

  // nueva mano/ronda: todos a su sitio
  const roundKey = view ? `${view.round}` : '';
  useEffect(() => { setRoundAt(Date.now()); }, [roundKey]);

  // Estado para la escena
  const sceneState = useMemo(() => {
    if (mode !== 'game') return { mode: 'home' };
    const offsets = {};
    for (const p of mesa.room?.players || []) if (p.x !== null && p.movedAt) offsets[p.name] = { x: p.x, z: p.z, at: p.movedAt };
    Object.assign(offsets, localOffsets);
    const pokes = [
      ...(mesa.room?.events || []).filter(e => e.kind === 'poke').map(e => ({ t: e.t, toName: e.toName })),
      ...localPokes,
    ].sort((a, b) => a.t - b.t);
    let seats;
    if (view) {
      seats = view.seats.map((s, i) => ({
        key: i === you ? 'me' : `s-${i}`, // por asiento: los que salieron al elegir el número siguen siendo los mismos
        name: s.name,
        isYou: i === you,
        count: s.count,
        human: s.kind === 'human',
        role: gameType === 'culo' ? s.role : null,
        crown: gameType === 'culo' ? s.role === 'presi' : i === view.czar,
        active: gameType === 'culo'
          ? (view.phase === 'playing' && view.turn === i) || (view.phase === 'exchange' && view.exchange?.some(e => e.from === i && !e.done))
          : (view.phase === 'submitting' && i !== view.czar && !view.submitted.includes(i)) || (view.phase === 'judging' && i === view.czar),
      }));
      if (you < 0) seats.unshift({ key: 'me', name: me?.name || 'Tú', isYou: true, count: 0 });
    } else {
      const others = (mesa.room?.players || []).filter(p => p.pid !== mesa.room?.you);
      // nada más elegir cuántos sois, salen del bol (sin esperar al servidor)
      const n = seatCount && (busy || roomGame?.type === gameType) ? Math.max(seatCount, 1 + others.length) : 1 + others.length;
      seats = [
        { key: 'me', name: me?.name || 'Tú', isYou: true, count: 0 },
        ...Array.from({ length: n - 1 }, (_, k) => ({ key: `s-${k + 1}`, name: others[k]?.name || '', human: !!others[k], count: 0 })),
      ];
    }
    const st = {
      mode: 'game', gameType, mySlug, seats, offsets, pokes, roundAt, cards, camKey: `game-${turnSeq}`,
      // cada mano nueva se reparte desde la caja (en CCH solo al empezar)
      dealKey: view && roomGame ? (gameType === 'culo' ? `${roomGame.id}-${view.round}` : roomGame.id) : null,
      hand: view && you >= 0 ? {
        ids: (view.seats[you].hand || []).filter(id => !pending.includes(id) && !(mySubmitted.round === view.round && mySubmitted.ids.includes(id))),
        selected,
        kind: gameType,
      } : null,
    };
    if (view && gameType === 'culo') {
      // misma clave para la jugada local (optimista) y la del servidor: no se repite el vuelo
      st.pile = pending.length
        ? { key: `${you}-${pending.join(',')}`, cards: pending, seat: you }
        : view.lastPlay ? { key: `${view.lastPlay.seat}-${view.lastPlay.cards.join(',')}`, cards: view.lastPlay.cards, seat: view.lastPlay.seat + (you < 0 ? 1 : 0) } : null;
    }
    if (view && gameType === 'cah') {
      st.cah = {
        black: view.black ? { id: view.black.id, text: cards[view.black.id]?.text || '…', pick: view.black.pick } : null,
        phase: view.phase,
        submitted: view.submitted,
        answers: view.answers.map(a => ({ index: a.index, texts: a.cards.map(id => cards[id]?.text || '…') })),
        winner: view.pickedIndex,
        canChoose: view.czar === you,
        you,
        seatShift: you < 0 ? 1 : 0,
        mine: mySubmitted.round === view.round ? mySubmitted.ids.map(id => cards[id]?.text || '…') : null,
      };
    }
    return st;
  }, [mode, view, you, gameType, mySlug, mesa.room, localOffsets, localPokes, roundAt, cards, me?.name, turnSeq, selected, roomGame, mySubmitted, pending, seatCount, busy]);
  bridge.current.state = sceneState;

  // --- Indicaciones en su momento ----------------------------------------------
  useEffect(() => {
    if (mode !== 'home') return undefined;
    const t = setTimeout(() => {
      ['home-drag', 'home-games', 'home-bowl', 'home-croquetas', 'home-camera'].forEach(id => tips.show(id));
    }, 4800);
    return () => clearTimeout(t);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const myTurn = !!view && gameType === 'culo' && view.phase === 'playing' && view.turn === you;
  const myExchange = view && gameType === 'culo' && view.phase === 'exchange' ? view.exchange?.find(e => e.from === you && !e.done) : null;
  const canSubmit = !!view && gameType === 'cah' && view.phase === 'submitting' && you >= 0 && you !== view.czar && !view.submitted.includes(you);
  const isCzar = !!view && gameType === 'cah' && view.czar === you;
  const pick = view?.black?.pick || 1;

  useEffect(() => {
    if (mode !== 'game') return;
    if (!me) tips.show('game-join');
    else if (!roomGame) tips.show('game-deal');
    else if (view && you >= 0) {
      if (gameType === 'culo') {
        tips.show('culo-rules');
        if (myExchange) tips.show('culo-exchange');
        if (myTurn) tips.show('culo-turn');
      } else {
        tips.show('cah-rules');
        if (canSubmit) tips.show('cah-submit');
        if (isCzar && view.phase === 'judging') tips.show('cah-czar');
      }
      tips.show('poke');
    }
  }, [mode, me, roomGame, view?.version, myTurn, !!myExchange, canSubmit, isCzar]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Anuncios ----------------------------------------------------------------
  const prev = useRef({});
  useEffect(() => {
    if (!view) return;
    const p = prev.current;
    // cuando te toca, la cámara vuelve una vez a tu vista (luego es libre)
    const myMoment = myTurn || !!myExchange || canSubmit || (isCzar && view.phase === 'judging');
    if (myMoment && !p.myMoment) setTurnSeq(n => n + 1);
    if (gameType === 'culo') {
      if (myTurn && !p.myTurn) { blip('turn'); announce('Te toca', view.lastPlay ? `Supera ${playLabel(view.lastPlay)} o pasa` : 'Sales tú: echa lo que quieras', 'accent', 1200); }
      if (view.phase === 'roundEnd' && p.phase !== 'roundEnd') {
        const mine = view.seats[you]?.role;
        announce('Fin de la mano', mine ? `Eres ${ROLE_LABELS[mine] || mine}` : '', mine === 'presidente' ? 'win' : 'accent', 1600);
      }
    } else {
      if (canSubmit && !p.canSubmit) { blip('turn'); announce('Juega tu carta', `Completa la frase (elige ${pick})`, 'accent', 1200); }
      if (view.phase === 'judging' && p.phase !== 'judging' && isCzar) { blip('turn'); announce('Eres el Zar', 'Elige la mejor respuesta', 'accent', 1200); }
      if (view.phase === 'result' && p.phase !== 'result' && view.winner) {
        const w = view.winner.seat;
        if (w === you) blip('win');
        announce(w === you ? '¡Ganas la ronda!' : `Gana ${view.seats[w]?.name}`, '', w === you ? 'win' : 'accent', 1500);
      }
    }
    prev.current = { myTurn, phase: view.phase, canSubmit, myMoment };
  }, [view?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Acciones -------------------------------------------------------------------
  const join = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try { await mesa.join(name.trim()); } catch {}
    setBusy(false);
  };
  // elegir cuántos sois = repartir ya (los huecos, bots que salen del bol)
  const deal = async (n) => {
    setSeatCount(n);
    setBusy(true);
    await mesa.act({ type: 'start', game: gameType, seats: n });
    setBusy(false);
  };
  const sit = async () => { setBusy(true); try { await g.sit(me?.name || name || 'Nachito'); } catch {} setBusy(false); };

  const hand = view && you >= 0 ? view.seats[you].hand || [] : [];
  const hypothetical = (ids) => validatePlay({ ...view, seats: view.seats.map((s, i) => ({ hand: i === you ? hand : [] })) }, you, ids);
  const toggleCulo = (id) => {
    if (!myTurn && !myExchange) return;
    setSelected((sel) => {
      if (sel.includes(id)) return sel.filter(x => x !== id);
      if (myExchange) return sel.length >= myExchange.count ? [...sel.slice(1), id] : [...sel, id];
      const same = sel.filter(x => rankOf(x) === rankOf(id));
      return [...same, id].slice(-4);
    });
  };
  const playCulo = async (ids = selected) => {
    if (myExchange) {
      if (ids.length !== myExchange.count) return;
      if (await g.act({ type: 'give', cards: ids })) setSelected([]);
      return;
    }
    if (!myTurn || !ids.length || hypothetical(ids)) return;
    setSelected([]);
    setInspect(null);
    // vuelan desde tu mano 3D (la misma carta que tenías cogida)
    bridge.current.throwCards?.(ids, 'culo');
    // al instante: salen de tu mano y caen en la mesa (sin esperar al servidor)
    setPending(ids);
    await g.act({ type: 'play', cards: ids });
    setPending([]);
  };
  const toggleCah = (id) => {
    if (!canSubmit) return;
    setSelected((sel) => (sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id].slice(-pick)));
  };
  const submitCah = async (ids = selected) => {
    if (!canSubmit || ids.length !== pick) return;
    setSelected([]);
    setInspect(null);
    bridge.current.throwCards?.(ids, 'cah');
    setMySubmitted({ round: view.round, ids });
    if (!(await g.act({ type: 'submit', cards: ids }))) setMySubmitted({ round: -1, ids: [] });
  };
  useEffect(() => { setSelected([]); }, [view?.round, view?.phase]);

  // tus cartas 3D (en las manitas de tu Dorito)
  // al tocar una carta: se elige (si se puede) y se ve en grande en la esquina
  bridge.current.onToggleCard = (id) => {
    setInspect(id);
    return gameType === 'culo' ? toggleCulo(id) : toggleCah(id);
  };
  bridge.current.onPlayCards = (id) => {
    if (gameType === 'culo') {
      const ids = selected.includes(id) ? selected : (myExchange ? [id] : [...selected.filter(x => rankOf(x) === rankOf(id)), id]);
      playCulo(ids);
    } else {
      const ids = selected.includes(id) ? selected : [...selected, id].slice(-pick);
      submitCah(ids);
    }
  };
  bridge.current.onZoomCard = (id) => setZoomId(id);

  const playError = myTurn && selected.length ? hypothetical(selected) : null;
  const error = mesa.error || g.error;
  const slugOf = (type) => Object.keys(TYPE_OF).find(k => TYPE_OF[k] === type);
  const endGame = async () => { setSelected([]); await mesa.act({ type: 'end' }); };
  // empezar (o cambiar a) un juego: desde las cajas de la mesa o el panel
  const startType = async (type) => {
    unlockAudio();
    setGameType(type); setMySlug(slugOf(type)); setMode('game'); setSelected([]);
    if (!me) return;
    if (roomGame && roomGame.type !== type) await mesa.act({ type: 'end' });
    if (!roomGame || roomGame.type !== type) {
      const n = seatCount || (type === 'culo' ? 5 : 4);
      setSeatCount(n);
      setBusy(true);
      await mesa.act({ type: 'start', game: type, seats: n });
      setBusy(false);
    }
  };
  bridge.current.onPickBox = (type) => startType(type);
  const statusLine = !view ? '' : gameType === 'culo'
    ? (myTurn ? (view.lastPlay ? `Te toca: supera ${playLabel(view.lastPlay)} o pasa` : 'Te toca: sales tú')
      : myExchange ? `Intercambio: da tus ${myExchange.count} peores`
        : view.phase === 'roundEnd' ? 'Fin de la mano'
          : view.turn !== null ? `Turno de ${view.seats[view.turn]?.name}` : '')
    : (view.phase === 'submitting' ? (canSubmit ? `Elige ${pick} carta${pick > 1 ? 's' : ''}` : isCzar ? 'Eres el Zar: espera a las respuestas' : 'Esperando respuestas…')
      : view.phase === 'judging' ? (isCzar ? 'Toca las cartas de la mesa y elige la ganadora' : 'El Zar está eligiendo…')
        : view.phase === 'result' ? 'Ronda terminada' : view.phase === 'gameOver' ? 'Fin de la partida' : '');
  const otherGame = mode === 'game' && roomGame && roomGame.type !== gameType;
  const people = (mesa.room?.players || []).map(p => p.name);

  return (
    <>
      <NachoTable pieces={pieces} archive={archive} bridge={bridge} />

      <TipBox tip={tips.current} onSkip={tips.skip} />
      <Announcer item={ann} />

      {onomas.map(o => (
        <span key={o.id} className="mesa-onoma" style={{ left: o.x, top: o.y }}>{o.text}</span>
      ))}

      {mode === 'game' && (
        <div className="mesa-hud">
          <div className="mesa-dropzone" ref={zoneRef} aria-hidden="true" />
          <nav className="mesa-bar" aria-label="Partida">
            <button type="button" className="mesa-btn mesa-btn--dark" onClick={leave} title="Los Doritos vuelven al bol"><i aria-hidden="true">↩</i> Al bol</button>
            <span className={`mesa-logo mesa-logo--${gameType}`}>{TITLE[gameType]}</span>
            {roomGame && <button type="button" className="mesa-btn mesa-btn--dark" onClick={endGame}><i aria-hidden="true">✕</i> Terminar</button>}
          </nav>

          {/* estado, en una esquina */}
          <aside className="mesa-card" aria-live="polite">
            {!me && (
              <form onSubmit={join}>
                <b className="mesa-card__k">Tu nombre</b>
                <div className="mesa-card__row">
                  <input className="mesa-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus placeholder="Escríbelo…" aria-label="Tu nombre" />
                  <button className="mesa-btn mesa-btn--go" disabled={busy || !name.trim()}>{busy ? '…' : 'Entrar'}</button>
                </div>
              </form>
            )}
            {me && !roomGame && (
              <>
                <b className="mesa-card__k">¿Cuántos jugáis?</b>
                <div className="mesa-card__row" role="radiogroup" aria-label="Jugadores (elegir reparte)">
                  {(gameType === 'culo' ? [4, 5, 6] : [3, 4, 5, 6, 8]).map(n => (
                    <button key={n} type="button" role="radio" aria-checked={seatCount === n} disabled={busy} className={`mesa-num ${seatCount === n ? 'is-on' : ''}`} onClick={() => deal(n)}>{n}</button>
                  ))}
                </div>
                <span className="mesa-card__s">{busy ? 'Barajando… ¡salen del bol!' : `En la mesa: ${people.join(', ') || me.name}. El resto, bots.`}</span>
              </>
            )}
            {me && otherGame && (
              <>
                <b className="mesa-card__k">Están jugando a {TITLE[roomGame.type]}</b>
                <div className="mesa-card__row">
                  <button type="button" className="mesa-btn mesa-btn--go" onClick={() => startType(roomGame.type)}>Unirme</button>
                  <button type="button" className="mesa-btn mesa-btn--dark" onClick={() => startType(gameType, true)}>Cambiar a {TITLE[gameType]}</button>
                </div>
              </>
            )}
            {playing && view && you < 0 && (
              <>
                <b className="mesa-card__k">Partida en marcha</b>
                <button type="button" className="mesa-btn mesa-btn--go" disabled={busy} onClick={sit}>Sentarme (ocupo un bot)</button>
              </>
            )}
            {playing && !view && <b className="mesa-card__k">Barajando…</b>}
            {view && you >= 0 && <span className="mesa-card__s">{statusLine}</span>}
            {playError && <span className="mesa-card__err">{playError}</span>}
          </aside>

          {/* acciones de tu turno (las cartas están en 3D, en las manitas de tu Dorito) */}
          {view && you >= 0 && (
            <div className="mesa-play" ref={dropRef}>
              <div className="mesa-actions">
                {gameType === 'culo' && myTurn && view.lastPlay && (
                  <button type="button" className="mesa-btn mesa-btn--dark mesa-btn--big" onClick={() => g.act({ type: 'pass' })}>Paso</button>
                )}
                {gameType === 'culo' && (myTurn || myExchange) && (
                  <button type="button" className="mesa-btn mesa-btn--go mesa-btn--big" disabled={myExchange ? selected.length !== myExchange.count : !selected.length || !!playError} onClick={() => playCulo()}>
                    {myExchange ? `Dar ${myExchange.count}` : selected.length ? `Echar ${selected.length}` : 'Elige cartas'}
                  </button>
                )}
                {gameType === 'culo' && view.phase === 'roundEnd' && (
                  <button type="button" className="mesa-btn mesa-btn--go mesa-btn--big" onClick={() => g.act({ type: 'start' })}>Otra mano</button>
                )}
                {gameType === 'cah' && canSubmit && (
                  <button type="button" className="mesa-btn mesa-btn--go mesa-btn--big" disabled={selected.length !== pick} onClick={() => submitCah()}>
                    {selected.length === pick ? 'Jugar' : `Elige ${pick - selected.length}`}
                  </button>
                )}
                {gameType === 'cah' && view.phase === 'result' && (
                  <button type="button" className="mesa-btn mesa-btn--dark mesa-btn--big" onClick={() => g.act({ type: 'next' })}>Siguiente ronda</button>
                )}
                {gameType === 'cah' && view.phase === 'gameOver' && (
                  <button type="button" className="mesa-btn mesa-btn--go mesa-btn--big" onClick={() => g.act({ type: 'start' })}>Otra partida</button>
                )}
              </div>
            </div>
          )}

          {inspect && cards[inspect] && hand.includes(inspect) && !pending.includes(inspect) && (
            <aside className="mesa-inspect" key={inspect} role="dialog" aria-label="Carta elegida">
              <button type="button" className="mesa-inspect__x" onClick={() => setInspect(null)} aria-label="Cerrar">✕</button>
              <div className="mesa-inspect__card">
                {gameType === 'culo' ? <CardFace id={inspect} card={cards[inspect]} /> : <CahCard text={cards[inspect].text} />}
              </div>
              <span className="mesa-inspect__s">
                {selected.includes(inspect) ? 'Elegida · arrástrala a la mesa o pulsa el botón' : (myTurn || myExchange || canSubmit) ? 'Tócala en tu mano para elegirla' : 'Aún no es tu turno'}
              </span>
            </aside>
          )}

          {zoomId && cards[zoomId] && (
            <ZoomCard onClose={() => setZoomId(null)}>
              {gameType === 'culo' ? <CardFace id={zoomId} card={cards[zoomId]} /> : <CahCard text={cards[zoomId].text} />}
            </ZoomCard>
          )}

          {view && gameType === 'cah' && view.phase === 'result' && <Confetti pieces={40} />}
        </div>
      )}

      {preview && view && (
        <ZoomCard onClose={() => setPreview(null)}>
          <div className="mesa-preview" onClick={(e) => e.stopPropagation()}>
            <CahCard color="black"><FilledSentence black={cards[view.black?.id]?.text} answers={preview.cards.map(id => cards[id]?.text)} /></CahCard>
            {isCzar && view.phase === 'judging' ? (
              <button type="button" className="gbtn gbtn--primary gbtn--block" onClick={async () => { setPreview(null); await g.act({ type: 'choose', index: preview.index }); }}>¡Gana esta!</button>
            ) : (
              <button type="button" className="gbtn gbtn--ghost gbtn--block" onClick={() => setPreview(null)}>Cerrar</button>
            )}
          </div>
        </ZoomCard>
      )}

      {error && <div className="mesa-error" role="alert">{error}</div>}
    </>
  );
}

