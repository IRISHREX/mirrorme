import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';

interface QrBoxProps {
  value: string;
  size?: number;
}

export default function QrBox({ value, size = 180 }: QrBoxProps) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const data = qr.modules.data;
      const rows: boolean[][] = [];
      for (let r = 0; r < count; r += 1) {
        const row: boolean[] = [];
        for (let c = 0; c < count; c += 1) {
          row.push(Boolean(data[r * count + c]));
        }
        rows.push(row);
      }
      return { count, rows };
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return null;

  const pad = 10;
  const inner = size - pad * 2;
  const cell = inner / matrix.count;

  return (
    <View style={[styles.wrap, { width: size, height: size, padding: pad }]}>
      <View style={{ width: inner, height: inner }}>
        {matrix.rows.map((row, rIdx) => (
          <View key={rIdx} style={{ flexDirection: 'row', height: cell }}>
            {row.map((dark, cIdx) => (
              <View
                key={cIdx}
                style={{
                  width: cell,
                  height: cell,
                  backgroundColor: dark ? '#0f172a' : '#ffffff',
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
