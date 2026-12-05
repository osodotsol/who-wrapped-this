/** Server-clock estimate. offset = serverNow + rtt/2 - localReceive, keeping the lowest-RTT sample (re-armed every 60 s). */
export class Clock {
  offset = 0
  private best = Infinity
  private bestAt = 0
  private has = false
  private local: () => number
  constructor(local: () => number = Date.now) { this.local = local }
  observe(serverNow: number, sentAt: number, recvAt: number): void {
    const rtt = Math.max(0, recvAt - sentAt)
    if (this.has && rtt > this.best && recvAt - this.bestAt < 60_000) return
    this.offset = serverNow + rtt / 2 - recvAt
    this.best = rtt
    this.bestAt = recvAt
    this.has = true
  }
  /** A pushed frame has an unknown transit time: use it only as a coarse estimate that real round trips replace. */
  observeFrame(serverNow: number, recvAt: number): void { this.observe(serverNow, recvAt - 400, recvAt) }
  now(): number { return this.local() + this.offset }
}
