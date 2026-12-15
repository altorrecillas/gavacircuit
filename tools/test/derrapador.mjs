// Piloto de pruebas que derrapa (para tools/test/modos_logica.mjs y tools/test/modos.mjs, en Node y en el navegador):
// lleva el coche del jugador con el derrape asistido (veh.assist, game/vehicle.js) siguiendo al piloto automático
// (game/driver.js): al entrar en cada curva tira del freno de mano un instante y sostiene el volante hacia dentro
// mientras dura la curva, más o menos según si el coche traza más abierto o más cerrado de lo que pide; al acabar la curva, o si el piloto pide girar al otro
// lado, suelta y endereza. Hace lo que haría un jugador que derrapa en todas las curvas sin enlazar a propósito.
//   const ctl = derrapador(driver, spec);   …   veh.step(ctl(veh, dt, coches), dt)
import * as F from '../../src/game/vehicle.js';
const { gripK } = F, giroK = F.giroK || (() => 1);

export function derrapador(drv, sp) {
  const c = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
  let tMano = 0, dir = 0, tFin = 0, espera = 0, rumbo = null, curva = 0;
  return (veh, dt, E) => {
    const k = drv.control(veh, dt, E), v = veh.speed;
    const amax = sp.tyre.mu * gripK(v) * giroK(v) * 9.81 * 1.1;
    const lim = Math.min(sp.steer.lock, Math.atan(sp.wb * amax / Math.max(v, 5) ** 2) * 1.5 + 0.135 + Math.abs(veh.slipAngle || 0) * 0.9);
    const quiere = k.angle / lim, a = Math.abs(k.angle), lado = Math.sign(k.angle);
    espera -= dt; tMano -= dt;
    // la curvatura que lleva (cuánto gira su movimiento por metro), suavizada
    const rb = Math.atan2(veh.vel.z, veh.vel.x), dr = rumbo === null ? 0 : Math.atan2(Math.sin(rb - rumbo), Math.cos(rb - rumbo)); rumbo = rb;
    curva += (dr / Math.max(0.05, v * dt) - curva) * Math.min(1, dt * 12);
    if (!dir && a > 0.05 && v > 10 && espera <= 0) { dir = lado; tMano = 0.2; tFin = 0; }
    if (dir) {
      // la curva se acaba (o el piloto pide el otro lado un rato): se suelta
      tFin = a < 0.02 || lado === -dir ? tFin + dt : 0;
      if (tFin > 0.25 || (!veh.drifting && tMano < -0.4) || v < 8) { dir = 0; espera = 0.35; }
    }
    if (dir) {
      c.steer = dir * Math.min(1, Math.max(0.22, 0.45 + a * 1.5 + (Math.tan(a) / sp.wb * (lado === dir ? 1 : 0) - curva * dir) * 9));
      c.handbrake = tMano > 0; c.throttle = 0.9; c.brake = 0;
    } else {
      c.steer = Math.max(-1, Math.min(1, quiere)); c.handbrake = false; c.throttle = k.throttle; c.brake = k.brake;
    }
    return c;
  };
}
