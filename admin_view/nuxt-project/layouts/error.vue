<template>
  <v-app dark>
    <div v-if="error.notice">
      <h1>{{ error.notice }}</h1>
      <button
        v-if="error.statusCode === 403"
        type="button"
        @click="$auth.logout()"
      >
        ログアウト
      </button>
    </div>
    <h1 v-else-if="error.statusCode === 404">
      {{ pageNotFound }}
    </h1>
    <h1 v-else>
      {{ otherError }}
    </h1>
    <NuxtLink v-if="!error.notice" to="/"> Home page </NuxtLink>
  </v-app>
</template>

<script>
export default {
  layout: "empty",
  props: {
    error: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      pageNotFound: "404 Not Found",
      otherError: "An error occurred",
    };
  },
  mounted() {
    if (this.error.statusCode === 401) {
      this.$router.replace("/reauthentication_required");
    }
  },
  head() {
    const title =
      this.error.statusCode === 404 ? this.pageNotFound : this.otherError;
    return {
      title,
    };
  },
};
</script>

<style scoped>
h1 {
  font-size: 20px;
}
</style>
