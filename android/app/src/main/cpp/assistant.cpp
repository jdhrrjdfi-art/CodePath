#include <jni.h>
#include <android/log.h>
#include "llama.h"
#include <chrono>
#include <cstdio>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include <unistd.h>

using Clock = std::chrono::steady_clock;
static bool expired(void *start) { return Clock::now() > *static_cast<Clock::time_point *>(start); }
static void quiet(ggml_log_level, const char *, void *) {}

extern "C" JNIEXPORT jbyteArray JNICALL Java_dev_codepath_ai_preview_AssistantService_infer(JNIEnv *environment, jclass, jint descriptor, jbyteArray input, jint maxTokens, jobject progress) {
    try {
        const auto reportMethod = environment->GetMethodID(environment->GetObjectClass(progress), "accept", "(I)V");
        const auto report = [&](int percent) {
            environment->CallVoidMethod(progress, reportMethod, percent);
        };
        if (!reportMethod) return nullptr;
        const int tokenLimit = maxTokens == 640 || maxTokens == 384 ? maxTokens : 192;
        auto deadline = Clock::now() + std::chrono::seconds(tokenLimit == 640 ? 175 : tokenLimit == 384 ? 110 : 85);
        const auto inputSize = environment->GetArrayLength(input);
        if (inputSize < 1 || inputSize > 10000 || descriptor < 0) throw std::runtime_error("Invalid request");
        std::string prompt(inputSize, '\0');
        environment->GetByteArrayRegion(input, 0, inputSize, reinterpret_cast<jbyte *>(prompt.data()));
        llama_log_set(quiet, nullptr);
        llama_backend_init();
        auto modelParameters = llama_model_default_params();
        modelParameters.n_gpu_layers = 0;
        modelParameters.load_mode = LLAMA_LOAD_MODE_MMAP;
        // Binder grants access to the open descriptor, not to the private file path.
        // Keep Java's descriptor ownership separate from the stream used by llama.cpp.
        const int duplicate = dup(descriptor);
        if (duplicate < 0) throw std::runtime_error("Model descriptor duplication failed");
        FILE *stream = fdopen(duplicate, "rb");
        if (!stream) {
            close(duplicate);
            throw std::runtime_error("Model descriptor stream failed");
        }
        std::unique_ptr<FILE, decltype(&fclose)> modelFile(stream, fclose);
        std::unique_ptr<llama_model, decltype(&llama_model_free)> model(llama_model_load_from_file_ptr(modelFile.get(), modelParameters), llama_model_free);
        if (!model) throw std::runtime_error("Model load failed");
        report(16);
        const auto *vocabulary = llama_model_get_vocab(model.get());
        int required = -llama_tokenize(vocabulary, prompt.data(), prompt.size(), nullptr, 0, true, true);
        if (required < 1 || required > 831) throw std::runtime_error("Context too long");
        std::vector<llama_token> tokens(required);
        if (llama_tokenize(vocabulary, prompt.data(), prompt.size(), tokens.data(), tokens.size(), true, true) < 0) throw std::runtime_error("Tokenization failed");
        auto parameters = llama_context_default_params();
        parameters.n_ctx = tokenLimit > 192 ? 1536 : 1024;
        parameters.n_batch = 128;
        parameters.n_ubatch = 128;
        parameters.n_threads = 2;
        parameters.n_threads_batch = 2;
        parameters.abort_callback = expired;
        parameters.abort_callback_data = &deadline;
        std::unique_ptr<llama_context, decltype(&llama_free)> context(llama_init_from_model(model.get(), parameters), llama_free);
        if (!context) throw std::runtime_error("Context allocation failed");
        std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(llama_sampler_init_greedy(), llama_sampler_free);
        for (int offset = 0; offset < required; offset += 128) {
            int count = std::min(128, required - offset);
            if (llama_decode(context.get(), llama_batch_get_one(tokens.data() + offset, count)) != 0) throw std::runtime_error("Prompt evaluation failed");
        }
        report(26);
        std::string answer;
        std::vector<char> piece(256);
        for (int generated = 0; generated < tokenLimit; generated++) {
            if (expired(&deadline)) {
                if (tokenLimit > 192 && !answer.empty()) break;
                throw std::runtime_error("Time limit reached");
            }
            llama_token next = llama_sampler_sample(sampler.get(), context.get(), -1);
            if (llama_vocab_is_eog(vocabulary, next)) break;
            int count = llama_token_to_piece(vocabulary, next, piece.data(), piece.size(), 0, false);
            if (count < 0 && count > -4096) { piece.resize(-count); count = llama_token_to_piece(vocabulary, next, piece.data(), piece.size(), 0, false); }
            if (count < 0 || answer.size() + count > 16000) throw std::runtime_error("Invalid output");
            answer.append(piece.data(), count);
            if ((generated + 1) % 12 == 0) report(26 + (generated + 1) * 70 / tokenLimit);
            if (llama_decode(context.get(), llama_batch_get_one(&next, 1)) != 0) {
                if (tokenLimit > 192 && expired(&deadline) && !answer.empty()) break;
                throw std::runtime_error("Generation failed");
            }
        }
        jbyteArray output = environment->NewByteArray(answer.size());
        environment->SetByteArrayRegion(output, 0, answer.size(), reinterpret_cast<const jbyte *>(answer.data()));
        return output;
    } catch (const std::exception &failure) {
        __android_log_print(ANDROID_LOG_WARN, "CodePathAssistant", "%s", failure.what());
        environment->ThrowNew(environment->FindClass("java/lang/IllegalStateException"), "Local inference failed; shorten the context or question");
        return nullptr;
    }
}
