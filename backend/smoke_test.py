from sarvam_adapter import analyze_drift, run_stt, run_tts

TEST_TEXT = "Your PNR 482910 is confirmed for Rs 1,450 via ISRO Express."

print("1) Testing Bulbul TTS...")
tts = run_tts(TEST_TEXT, language_code="en-IN", speaker="simran_en_customer")
print(f"   OK | model={tts['model']} | latency={tts['latency_ms']}ms | b64_len={len(tts['audio_base64'])}")

print("2) Testing Saaras v4 STT (with word timestamps)...")
stt = run_stt(tts["audio_base64"], language_code="en-IN", mode="codemix")
print(f"   OK | latency={stt['latency_ms']}ms | heard={stt['transcript']}")
print(f"   Words captured: {len(stt['words'])} | sample={stt['words'][:3]}")

print("3) Testing Sarvam 105B drift analysis...")
analysis = analyze_drift(TEST_TEXT, [stt["transcript"]])
print(f"   OK |\n{analysis}")