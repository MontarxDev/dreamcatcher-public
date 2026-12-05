pub fn f32_to_i16_pcm(samples: &[f32]) -> Vec<i16> {
    samples
        .iter()
        .map(|s| {
            let v = (s * 32767.0).clamp(-32768.0, 32767.0);
            v as i16
        })
        .collect()
}
