/**
 * พื้นหลังลายกระดาษของหน้าแรก (hero + CTA)
 *
 * ใช้ <picture> ให้เบราว์เซอร์เลือกโหลด "ใบเดียว" ตามขนาดจอ แทน next/image สองใบที่สลับด้วย CSS
 * (สองใบนั้นต้องเป็น lazy ไม่งั้นโหลดทั้งคู่ — แต่ใบมือถือคือ LCP ของหน้าแรก lazy เลยทำให้ช้า)
 * จุดตัด = Tailwind `max-md` (ต่ำกว่า 768px) ให้ตรงกับ layout เดิม
 * AVIF q80 เก็บลายเม็ดกระดาษไว้ครบ เล็กกว่า webp เดิมราวครึ่งหนึ่ง · webp เดิมเป็น fallback
 *
 * ต้องวางในกล่องที่ position ไม่ใช่ static (เหมือน next/image `fill`)
 */
export default function HomeBackground({ priority = false }: { priority?: boolean }) {
  return (
    <picture>
      <source media="not all and (min-width: 768px)" type="image/avif" srcSet="/bg/bg-mobile.avif" />
      <source media="not all and (min-width: 768px)" type="image/webp" srcSet="/bg/bg-mobile.webp" />
      <source type="image/avif" srcSet="/bg/bg-main1.avif" />
      <img
        src="/bg/bg-main1.webp"
        alt=""
        decoding="async"
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
    </picture>
  );
}
