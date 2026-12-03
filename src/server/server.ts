import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type FinishReq,
  type FinishRsp,
  type GalleryRsp,
  type InitRsp,
} from '../shared/api.ts'
import {routeFinish, routeGallery, routeInit} from './game.ts'
import {createDailyPost} from './post.ts'

type AnyRsp =
  | InitRsp
  | FinishRsp
  | GalleryRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: msg, status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const url = new URL(reqMsg.url ?? '/', 'http://localhost')
  const endpoint = url.pathname.slice(1) as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.Init:
        rsp = await routeInit(url.searchParams.has('peek'))
        break
      case Endpoint.Finish:
        rsp = await routeFinish(await readJson<FinishReq>(reqMsg))
        break
      case Endpoint.Gallery:
        rsp = await routeGallery()
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuNewPost()
        break
      case Endpoint.OnAppInstall:
      case Endpoint.OnDailyPost:
        rsp = await routeCreateDaily()
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const post = await createDailyPost()
  return {
    showToast: {
      text: post.created
        ? `Today's dig is open (${post.id}).`
        : "Today's dig already exists.",
      appearance: post.created ? 'success' : 'neutral',
    },
    navigateTo: post.url,
  }
}

/** App install and the daily cron both just ensure today's post exists. */
async function routeCreateDaily(): Promise<TriggerResponse> {
  await createDailyPost()
  return {}
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  return JSON.parse(`${Buffer.concat(chunks)}`)
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
