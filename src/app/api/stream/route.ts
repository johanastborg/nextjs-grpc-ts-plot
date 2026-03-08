import { NextResponse } from 'next/server';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let grpcCall: any = null;

    const stream = new ReadableStream({
        async start(controller) {
            const PROTO_PATH = path.resolve(process.cwd(), 'contract.proto');

            const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
                keepCase: true,
                longs: String,
                enums: String,
                defaults: true,
                oneofs: true,
                includeDirs: [path.resolve(process.cwd(), 'node_modules')]
            });

            // The package structure is empty in the proto file, so the service is at the root.
            const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const StreamService = (protoDescriptor.telemetry as any).StreamService as any;

            if (!StreamService) {
                controller.error(new Error('StreamService not found in proto definition'));
                return;
            }

            const client = new StreamService(
                'localhost:8080',
                grpc.credentials.createInsecure()
            );

            const call = client.GetLiveStream({});
            grpcCall = call;

            let isClosed = false;
            const encoder = new TextEncoder();

            call.on('data', (data: { value: number, timestamp: string | number }) => {
                if (isClosed) return;
                // SSE format
                try {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
                } catch (e) {
                    console.error('Error enqueuing data:', e);
                }
            });

            call.on('end', () => {
                if (isClosed) return;
                isClosed = true;
                try {
                    controller.close();
                } catch (e) {
                    console.error('Error closing stream:', e);
                }
            });

            call.on('error', (err: Error) => {
                if (isClosed) return;
                isClosed = true;
                console.error('gRPC Error:', err.message);
                try {
                    // Send an SSE error event and instruct client to wait 5 seconds before reconnecting
                    controller.enqueue(encoder.encode(`retry: 5000\nevent: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`));
                    controller.close();
                } catch (e) {
                    console.error("Failed to enqueue error", e);
                }
            });
        },
        cancel(reason) {
            console.log('Client canceled stream', reason);
            if (grpcCall) {
                grpcCall.cancel();
            }
        }
    });

    return new NextResponse(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
        },
    });
}
