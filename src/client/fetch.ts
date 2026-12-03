import {
  Endpoint,
  type FinishReq,
  type FinishRsp,
  type GalleryRsp,
  type InitRsp,
} from '../shared/api.ts'

async function request<T>(
  endpoint: string,
  init?: RequestInit,
): Promise<T | undefined> {
  let rsp: Response
  try {
    rsp = await fetch(endpoint, {
      ...init,
      headers: {Accept: 'application/json', ...init?.headers},
    })
  } catch (err) {
    console.error(`HTTP error: ${err instanceof Error ? err.message : err}`)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    console.error(`HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`)
    return
  }

  return (await rsp.json()) as T
}

/** `peek` (feed card) skips shard assignment so lurkers don't take a shard. */
export function fetchInit(peek = false): Promise<InitRsp | undefined> {
  return request<InitRsp>(peek ? `${Endpoint.Init}?peek=1` : Endpoint.Init)
}

export function fetchFinish(req: FinishReq): Promise<FinishRsp | undefined> {
  return request<FinishRsp>(Endpoint.Finish, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(req),
  })
}

export function fetchGallery(): Promise<GalleryRsp | undefined> {
  return request<GalleryRsp>(Endpoint.Gallery)
}
