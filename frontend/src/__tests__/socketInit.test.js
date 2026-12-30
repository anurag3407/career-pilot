import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'

const ioMock = vi.fn()
vi.mock('socket.io-client', () => ({
  io: (...args) => ioMock(...args),
}))

const fakeSocket = () => ({
  on: vi.fn(),
  io: { on: vi.fn(), engine: { transport: { name: 'polling' }, once: vi.fn() } },
  disconnect: vi.fn(),
})

describe('initializeSocket with a socket URL and a signed-in user', () => {
  let service

  beforeAll(async () => {
    vi.stubEnv('VITE_SOCKET_URL', 'https://socket.example.test')
    service = await import('../services/socket')
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  beforeEach(() => {
    // A signed-in D1 session, as the app stores it.
    window.localStorage.setItem(
      'careerpilot:d1:session',
      JSON.stringify({ access_token: 'token', expires_at: new Date(Date.now() + 3_600_000).toISOString() })
    )
    ioMock.mockImplementation(fakeSocket)
  })

  afterEach(() => {
    service.disconnectSocket()
    ioMock.mockReset()
    window.localStorage.clear()
  })

  it('creates one client when it is called twice at once', async () => {
    const [first, second] = await Promise.all([
      service.initializeSocket(),
      service.initializeSocket(),
    ])

    expect(ioMock).toHaveBeenCalledTimes(1)
    expect(first).not.toBeNull()
    expect(second).toBe(first)
    expect(service.getSocket()).toBe(first)
  })

  it('does not create a client if disconnectSocket runs while it is starting', async () => {
    const pending = service.initializeSocket()
    service.disconnectSocket()

    expect(await pending).toBeNull()
    expect(ioMock).not.toHaveBeenCalled()
    expect(service.getSocket()).toBeNull()
  })
})
