"use client";

import { useEffect, useState, useRef } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

export default function Home() {
  const [dataPoints, setDataPoints] = useState<{ x: string; y: number }[]>([]);
  const MAX_POINTS = 500; // 10 seconds at 50Hz
  const eventSourceRef = useRef<EventSource | null>(null);
  const [connectionState, setConnectionState] = useState<string>('Connecting...');

  useEffect(() => {
    // Connect to our Next.js API route that proxies the gRPC stream
    eventSourceRef.current = new EventSource('/api/stream');

    eventSourceRef.current.onopen = () => {
      setConnectionState('Connected');
    };

    eventSourceRef.current.onmessage = (event) => {
      try {
        const point = JSON.parse(event.data);
        const date = new Date(parseInt(point.timestamp));
        const newPoint = {
          x: date.toISOString().split('T')[1].replace('Z', ''), // Time string e.g., 10:31:32.123
          y: parseFloat(point.value),
        };

        setDataPoints((prev) => {
          const updated = [...prev, newPoint];
          if (updated.length > MAX_POINTS) {
            return updated.slice(updated.length - MAX_POINTS);
          }
          return updated;
        });
      } catch (err) {
        console.error('Error parsing SSE data', err);
      }
    };

    eventSourceRef.current.addEventListener('error', (event: any) => {
      try {
        const errData = JSON.parse(event.data);
        setConnectionState(`Disconnected: ${errData.error} (Retrying soon)`);
      } catch {
        setConnectionState('Reconnecting...');
      }
    });

    eventSourceRef.current.onerror = (err: any) => {
      if (eventSourceRef.current?.readyState === EventSource.CONNECTING) {
        setConnectionState('Reconnecting...');
      } else if (eventSourceRef.current?.readyState === EventSource.CLOSED) {
        setConnectionState('Disconnected');
      }
    };

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, []);

  const chartData = {
    labels: dataPoints.map((dp) => dp.x),
    datasets: [
      {
        label: 'Stream Data',
        data: dataPoints.map((dp) => dp.y),
        borderColor: 'rgba(59, 130, 246, 1)', // Tailwind blue-500
        backgroundColor: 'rgba(59, 130, 246, 0.5)',
        pointRadius: 0,
        borderWidth: 2,
        tension: 0.2, // Smooth line
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: 0, // Disable animation for performance with high frequency
    },
    scales: {
      x: {
        title: {
          display: true,
          text: 'Time',
        },
        ticks: {
          maxTicksLimit: 10,
        },
      },
      y: {
        title: {
          display: true,
          text: 'Value',
        },
      },
    },
    plugins: {
      legend: {
        position: 'top' as const,
      },
      title: {
        display: true,
        text: '50Hz gRPC Stream Real-time Plot',
      },
    },
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-between p-24 bg-gray-50 text-gray-900">
      <div className="z-10 w-full max-w-5xl items-center justify-between font-mono text-sm">
        <h1 className="text-4xl font-bold text-center mb-8">Telemetry Stream</h1>

        <div className="w-full bg-white rounded-xl shadow-lg p-6" style={{ height: '600px' }}>
          <Line options={chartOptions} data={chartData} />
        </div>

        <div className="mt-8 text-center text-gray-500">
          <p className="flex items-center justify-center gap-2">
            Status:
            <span className={`px-2 py-1 rounded-full text-xs font-bold text-white ${connectionState === 'Connected' ? 'bg-green-500' :
                connectionState.startsWith('Reconnecting') ? 'bg-yellow-500' : 'bg-red-500'
              }`}>
              {connectionState}
            </span>
          </p>
          <p className="mt-2 text-xs">Points tracked: {dataPoints.length} / {MAX_POINTS}</p>
        </div>
      </div>
    </main>
  );
}
