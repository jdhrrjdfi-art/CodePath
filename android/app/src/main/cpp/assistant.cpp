#include <jni.h>
#include "llama.h"
#include <chrono>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

using Clock = std::chrono::steady_clock;
static bool expired(void *start) { return Clock::now() - *static_cast<Clock::time_point *>(start) > std::chrono::seconds(85); }
static void quiet(ggml_log_level, const char *, void *) {}

extern "C" JNIEXPORT jbyteArray JNICALL Java_dev_codepath_ai_preview_AssistantService_infer(JNIEnv *environment, jclass, jint descriptor, jbyteArray input) {
    try {
        const auto started = Clock::now();
        const auto inputSize = environment->GetArrayLength(input);
        if (inputSize < 1 || inputSize > 10000 || descriptor < 0) throw std::runtime_error("Invalid request");
        std::string prompt(inputSize, '\0');
        environment->GetByteArrayRegion(input, 0, inputSize, reinterpret_cast<jbyte *>(prompt.data()));
        llama_log_set(quiet, nullptr);
        llama_backend_init();
        auto modelParameters = llama_model_default_params();
        modelParameters.n_gpu_layers = 0;
        modelParameters.use_mmap = true;
        std::string filename = "/proc/self/fd/" + std::to_string(descriptor);
        std::unique_ptr<llama_model, decltype(&llama_model_free)> model(llama_model_load_from_file(filename.c_str(), modelParameters), llama_model_free);
        if (!model) throw std::runtime_error("Model load failed");
        const auto *vocabulary = llama_model_get_vocab(model.get());
        int required = -llama_tokenize(vocabulary, prompt.data(), prompt.size(), nullptr, 0, true, true);
        if (required < 1 || required > 831) throw std::runtime_error("Context too long");
        std::vector<llama_token> tokens(required);
        if (llama_tokenize(vocabulary, prompt.data(), prompt.size(), tokens.data(), tokens.size(), true, true) < 0) throw std::runtime_error("Tokenization failed");
        auto parameters = llama_context_default_params();
        parameters.n_ctx = 1024;
        parameters.n_batch = 128;
        parameters.n_ubatch = 128;
        parameters.n_threads = 2;
        parameters.n_threads_batch = 2;
        parameters.abort_callback = expired;
        parameters.abort_callback_data = const_cast<Clock::time_point *>(&started);
        std::unique_ptr<llama_context, decltype(&llama_free)> context(llama_init_from_model(model.get(), parameters), llama_free);
        if (!context) throw std::runtime_error("Context allocation failed");
        std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(llama_sampler_init_greedy(), llama_sampler_free);
        for (int offset = 0; offset < required; offset += 128) {
            int count = std::min(128, required - offset);
            if (llama_decode(context.get(), llama_batch_get_one(tokens.data() + offset, count)) != 0) throw std::runtime_error("Prompt evaluation failed");
        }
        std::string answer;
        for (int generated = 0; generated < 192; generated++) {
            if (expired(const_cast<Clock::time_point *>(&started))) throw std::runtime_error("Time limit reached");
            llama_token next = llama_sampler_sample(sampler.get(), context.get(), -1);
            if (llama_vocab_is_eog(vocabulary, next)) break;
            std::vector<char> piece(256);
            int count = llama_token_to_piece(vocabulary, next, piece.data(), piece.size(), 0, false);
            if (count < 0 && count > -4096) { piece.resize(-count); count = llama_token_to_piece(vocabulary, next, piece.data(), piece.size(), 0, false); }
            if (count < 0 || answer.size() + count > 8000) throw std::runtime_error("Invalid output");
            answer.append(piece.data(), count);
            if (llama_decode(context.get(), llama_batch_get_one(&next, 1)) != 0) throw std::runtime_error("Generation failed");
        }
        jbyteArray output = environment->NewByteArray(answer.size());
        environment->SetByteArrayRegion(output, 0, answer.size(), reinterpret_cast<const jbyte *>(answer.data()));
        return output;
    } catch (const std::exception &) {
        environment->ThrowNew(environment->FindClass("java/lang/IllegalStateException"), "Local inference failed; shorten the context or question");
        return nullptr;
    }
}
